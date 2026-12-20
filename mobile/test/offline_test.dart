import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:cosmoflow_mobile/core/api/api_client.dart';
import 'package:cosmoflow_mobile/core/auth/almacenamiento_seguro.dart';
import 'package:cosmoflow_mobile/core/auth/sesion_store.dart';
import 'package:cosmoflow_mobile/core/auth/usuario_sesion.dart';
import 'package:cosmoflow_mobile/core/notificaciones/recordatorios_service.dart';
import 'package:cosmoflow_mobile/core/offline/almacen_local.dart';
import 'package:cosmoflow_mobile/core/offline/cola_sin_conexion.dart';
import 'package:cosmoflow_mobile/core/offline/conectividad_service.dart';
import 'package:cosmoflow_mobile/core/offline/notas_local_store.dart';
import 'package:cosmoflow_mobile/core/offline/operacion_pendiente.dart';
import 'package:cosmoflow_mobile/core/offline/sincronizador_offline.dart';
import 'package:cosmoflow_mobile/core/offline/tareas_local_store.dart';
import 'package:cosmoflow_mobile/modules/auth/api/auth_api.dart';
import 'package:cosmoflow_mobile/modules/notas/api/notas_api.dart';
import 'package:cosmoflow_mobile/modules/notas/models/carpeta_model.dart';
import 'package:cosmoflow_mobile/modules/notas/models/nota_model.dart';
import 'package:cosmoflow_mobile/modules/tareas/api/tareas_api.dart';
import 'package:cosmoflow_mobile/modules/tareas/models/tarea_model.dart';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _AdaptadorFalso implements HttpClientAdapter {
  _AdaptadorFalso(this.responder);
  ResponseBody? Function(RequestOptions) responder;
  final List<String> peticiones = <String>[];
  final List<Map<String, dynamic>> cuerpos = <Map<String, dynamic>>[];
  final List<Object> claves = <Object>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    peticiones.add('${options.method} ${options.path}');
    if (options.data is Map) {
      cuerpos.add(Map<String, dynamic>.from(options.data as Map));
    }
    final clave = options.headers['Idempotency-Key'];
    if (clave != null) claves.add(clave);
    final respuesta = responder(options);
    if (respuesta == null) throw const SocketExceptionFalsa();
    return respuesta;
  }

  @override
  void close({bool force = false}) {}
}

class SocketExceptionFalsa implements Exception {
  const SocketExceptionFalsa();
}

ResponseBody _json(int status, Object cuerpo) => ResponseBody.fromString(
  jsonEncode(cuerpo),
  status,
  headers: <String, List<String>>{
    Headers.contentTypeHeader: <String>[Headers.jsonContentType],
  },
);

ResponseBody _vacio(int status) => ResponseBody.fromString('', status);

const _ana = UsuarioSesion(
  id: 1,
  nombre: 'Ana',
  email: 'ana@cosmoflow.com',
  emailVerificado: true,
);

({
  ApiClient api,
  _AdaptadorFalso red,
  _AdaptadorFalso redRefresh,
  SesionStore sesion,
  MemoriaAlmacenLocal almacen,
  ConectividadService conectividad,
  ColaSinConexion cola,
  NotasApi notas,
  TareasApi tareas,
})
_entorno({bool conRed = true}) {
  final sesion = SesionStore(
    almacenamientoSeguro: MemoriaAlmacenamientoSeguro(),
  )..establecerSesion(accessToken: 'jwt', usuario: _ana);
  final red = _AdaptadorFalso((_) => null);
  final redRefresh = _AdaptadorFalso((_) => null);
  final dio = Dio(BaseOptions(baseUrl: 'http://api'))..httpClientAdapter = red;
  final dioRefresh = Dio(BaseOptions(baseUrl: 'http://api'))
    ..httpClientAdapter = redRefresh;
  final api = ApiClient(sesionStore: sesion, dio: dio, dioRefresh: dioRefresh);
  final almacen = MemoriaAlmacenLocal();
  final conectividad = ConectividadService(estadoInicial: conRed);
  final cola = ColaSinConexion(
    apiClient: api,
    almacen: almacen,
    conectividad: conectividad,
  );
  final notasLocal = NotasLocalStore(almacen: almacen, cola: cola);
  final tareasLocal = TareasLocalStore(almacen: almacen, cola: cola);
  final notas = NotasApi(
    apiClient: api,
    cola: cola,
    local: notasLocal,
    conectividad: conectividad,
  );
  final tareas = TareasApi(
    apiClient: api,
    cola: cola,
    local: tareasLocal,
    conectividad: conectividad,
  );
  return (
    api: api,
    red: red,
    redRefresh: redRefresh,
    sesion: sesion,
    almacen: almacen,
    conectividad: conectividad,
    cola: cola,
    notas: notas,
    tareas: tareas,
  );
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  group('Compactación de operaciones', () {
    OperacionPendiente op({
      required TipoOperacionOffline tipo,
      int id = -1,
      Map<String, dynamic> datos = const <String, dynamic>{},
      String clave = 'k1',
    }) => OperacionPendiente(
      usuarioId: 1,
      entidad: TipoEntidadOffline.nota,
      tipo: tipo,
      entidadId: id,
      datos: datos,
      creadaEn: DateTime(2026, 1, 1),
      clave: clave,
    );

    test('crear + actualizar se fusiona en un solo crear con misma clave', () {
      final res = compactarOperaciones(
        <OperacionPendiente>[
          op(
            tipo: TipoOperacionOffline.crear,
            datos: <String, dynamic>{'titulo': 'A', 'contenido': '1'},
          ),
        ],
        op(
          tipo: TipoOperacionOffline.actualizar,
          datos: <String, dynamic>{'contenido': '2', 'carpetaId': null},
          clave: 'k2',
        ),
      );
      expect(res, hasLength(1));
      expect(res.first.tipo, TipoOperacionOffline.crear);
      expect(res.first.clave, 'k1');
      expect(res.first.datos['contenido'], '2');
      expect(res.first.datos.containsKey('carpetaId'), isTrue);
      expect(res.first.datos['carpetaId'], isNull);
    });

    test('crear + eliminar se cancelan sin viajar al servidor', () {
      final res = compactarOperaciones(<OperacionPendiente>[
        op(tipo: TipoOperacionOffline.crear),
      ], op(tipo: TipoOperacionOffline.eliminar));
      expect(res, isEmpty);
    });

    test('actualizar + actualizar preserva nulls explícitos', () {
      final res = compactarOperaciones(
        <OperacionPendiente>[
          op(
            tipo: TipoOperacionOffline.actualizar,
            id: 5,
            datos: <String, dynamic>{
              'titulo': 'Uno',
              'fechaVencimiento': '2026-12-10',
            },
          ),
        ],
        op(
          tipo: TipoOperacionOffline.actualizar,
          id: 5,
          datos: <String, dynamic>{'fechaVencimiento': null},
        ),
      );
      expect(res, hasLength(1));
      expect(res.first.datos['titulo'], 'Uno');
      expect(res.first.datos.containsKey('fechaVencimiento'), isTrue);
      expect(res.first.datos['fechaVencimiento'], isNull);
    });

    test('actualizar + eliminar se convierte en un solo eliminar', () {
      final res = compactarOperaciones(<OperacionPendiente>[
        op(tipo: TipoOperacionOffline.actualizar, id: 5),
      ], op(tipo: TipoOperacionOffline.eliminar, id: 5));
      expect(res, hasLength(1));
      expect(res.first.tipo, TipoOperacionOffline.eliminar);
    });
  });

  group('Notas y carpetas personales sin conexión', () {
    test('autoguardado offline de nota nueva crea una sola y actualiza el mismo ID local', () async {
      final env = _entorno(conRed: false);

      final creada = await env.notas.crear(titulo: 'Borrador', contenido: 'v1');
      expect(creada, isNotNull);
      expect(creada!.esLocal, isTrue);

      // Simulamos autoguardados posteriores sobre la misma nota local.
      final editada = await env.notas.actualizar(
        creada.id,
        titulo: 'Borrador final',
        contenido: 'v2',
        isFijada: true,
      );
      expect(editada.id, creada.id);
      expect(editada.titulo, 'Borrador final');
      expect(env.cola.pendientesUsuario(1), hasLength(1));

      // Se puede leer desde caché sin red.
      final pagina = await env.notas.obtenerTodos();
      expect(pagina.datos.map((n) => n.titulo), <String>['Borrador final']);

      // Al volver la red se envía un solo POST con Idempotency-Key.
      env.conectividad.marcarConRed();
      env.red.responder = (_) => _json(201, <String, Object>{
        'id': 99,
        'titulo': 'Borrador final',
        'contenido': 'v2',
        'isFijada': true,
        'tagIds': <int>[],
      });
      expect(await env.cola.sincronizar(), 1);
      expect(env.red.peticiones, <String>['POST /notas']);
      expect(await env.almacen.leerNota(1, creada.id), isNull);
      expect((await env.almacen.leerNota(1, 99))?.titulo, 'Borrador final');
    });

    test(
      'crear carpeta local y nota dentro mapea carpetaId al sincronizar',
      () async {
        final env = _entorno(conRed: false);

        final carpeta = await env.notas.crearCarpeta(nombre: 'Viajes');
        expect(carpeta.esLocal, isTrue);

        final nota = await env.notas.crear(
          titulo: 'Vuelos',
          carpetaId: carpeta.id,
        );
        expect(nota!.carpetaId, carpeta.id);

        env.conectividad.marcarConRed();
        env.red.responder = (o) {
          if (o.path == '/carpetas') {
            return _json(201, <String, Object>{'id': 10, 'nombre': 'Viajes'});
          }
          return _json(201, <String, Object>{
            'id': 50,
            'titulo': 'Vuelos',
            'contenido': '',
            'carpetaId': (o.data as Map)['carpetaId'],
          });
        };

        expect(await env.cola.sincronizar(), 2);
        expect(env.red.peticiones, <String>['POST /carpetas', 'POST /notas']);
        expect(env.red.cuerpos[1]['carpetaId'], 10);
        expect((await env.almacen.leerNota(1, 50))?.carpetaId, 10);
      },
    );

    test(
      'conflicto 404 en PUT de nota editada offline la recrea con POST',
      () async {
        final env = _entorno(conRed: true);
        await env.almacen.guardarNota(
          1,
          const NotaDto(id: 7, titulo: 'Original', contenido: 'texto'),
        );

        // Se cae la red en caliente y editamos la nota existente #7.
        env.red.responder = (_) => null;
        final editada = await env.notas.actualizar(
          7,
          titulo: 'Editada offline',
          contenido: 'texto nuevo',
        );
        expect(editada.titulo, 'Editada offline');
        expect(env.conectividad.tieneRed, isFalse);

        // Vuelve la red, pero la nota #7 fue borrada en web (PUT -> 404).
        env.red.peticiones.clear();
        env.conectividad.marcarConRed();
        env.red.responder = (o) {
          if (o.method == 'PUT' && o.path == '/notas/7') {
            return _json(404, <String, String>{'error': 'No existe'});
          }
          if (o.method == 'POST' && o.path == '/notas') {
            return _json(201, <String, Object>{
              'id': 77,
              'titulo': (o.data as Map)['titulo'],
              'contenido': (o.data as Map)['contenido'],
            });
          }
          return _vacio(204);
        };

        expect(await env.cola.sincronizar(), 1);
        expect(env.red.peticiones, <String>['PUT /notas/7', 'POST /notas']);
        expect(await env.almacen.leerNota(1, 7), isNull);
        expect((await env.almacen.leerNota(1, 77))?.titulo, 'Editada offline');
      },
    );
  });

  group('Tareas personales sin conexión y sincronizador Push→Pull', () {
    test('orden RN-43, filtros, calendario y CRUD offline completo', () async {
      final env = _entorno(conRed: false);

      final tSinFecha = await env.tareas.crear(
        titulo: 'Sin fecha',
        prioridad: PrioridadTarea.alta,
      );
      final tVenceAntes = await env.tareas.crear(
        titulo: 'Vence pronto',
        fechaVencimiento: '2026-12-10',
        prioridad: PrioridadTarea.baja,
      );
      final tFijada = await env.tareas.crear(
        titulo: 'Fijada',
        isFijada: true,
        fechaVencimiento: '2026-12-20',
      );

      final pendientes = await env.tareas.obtenerPendientes();
      expect(pendientes.datos.map((t) => t.id), <int>[
        tFijada!.id,
        tVenceAntes!.id,
        tSinFecha!.id,
      ]);

      final cal = await env.tareas.calendario('2026-12-01', '2026-12-31');
      expect(cal.map((t) => t.titulo), <String>['Fijada', 'Vence pronto']);

      // Completar y eliminar offline.
      await env.tareas.alternarCompletada(tVenceAntes);
      final trasCompletar = await env.tareas.obtenerUno(tVenceAntes.id);
      expect(trasCompletar.estado, EstadoTarea.completada);

      await env.tareas.eliminar(tSinFecha.id);
      expect(env.cola.pendientesUsuario(1), hasLength(2));
    });

    test('SincronizadorOffline hace Push→Pull paginado protegiendo cambios locales', () async {
      final env = _entorno(conRed: true);
      final authApi = AuthApi(
        apiClient: env.api,
        almacen: env.almacen,
        cola: env.cola,
      );
      final sinc = SincronizadorOffline(
        apiClient: env.api,
        authApi: authApi,
        almacen: env.almacen,
        cola: env.cola,
        conectividad: env.conectividad,
      );

      // Creamos una nota offline que se subirá en el Push.
      env.conectividad.marcarSinRed();
      await env.notas.crear(titulo: 'Desde móvil');

      // Simulamos también una nota #10 en caché con actualización pendiente.
      await env.almacen.guardarNota(
        1,
        const NotaDto(id: 10, titulo: 'Pendiente local', contenido: 'nuevo'),
      );

      env.conectividad.marcarConRed();
      env.red.responder = (o) {
        if (o.method == 'POST' && o.path == '/notas') {
          return _json(201, <String, Object>{
            'id': 88,
            'titulo': 'Desde móvil',
            'contenido': '',
          });
        }
        if (o.method == 'GET' && o.path == '/notas') {
          final pag = (o.queryParameters['pagina'] as num?)?.toInt() ?? 1;
          return _json(200, <String, Object>{
            'datos': pag == 1
                ? <Object>[
                    <String, Object>{'id': 88, 'titulo': 'Desde móvil'},
                  ]
                : <Object>[
                    <String, Object>{'id': 200, 'titulo': 'De la web p2'},
                  ],
            'pagina': pag,
            'totalPaginas': 2,
            'totalElementos': 2,
          });
        }
        if (o.method == 'GET' && o.path == '/carpetas') {
          return _json(200, <Object>[
            <String, Object>{'id': 5, 'nombre': 'Web'},
          ]);
        }
        if (o.method == 'GET' && o.path == '/tareas') {
          return _json(200, <String, Object>{
            'datos': <Object>[
              <String, Object>{
                'id': 300,
                'titulo': 'Tarea web',
                'estado': 'pendiente',
                'prioridad': 'media',
              },
            ],
            'pagina': 1,
            'totalPaginas': 1,
            'totalElementos': 1,
          });
        }
        if (o.method == 'GET' && o.path == '/tags') {
          return _json(200, <String, Object>{
            'datos': <Object>[
              <String, Object>{'id': 1, 'nombre': 'Urgente'},
            ],
            'pagina': 1,
            'totalPaginas': 1,
            'totalElementos': 1,
          });
        }
        return _vacio(200);
      };

      final enviadas = await sinc.sincronizar(forzarPull: true);
      expect(enviadas, 1);

      final notasLocales = await env.almacen.leerNotas(1);
      expect(notasLocales.map((n) => n.titulo).toSet(), <String>{
        'Desde móvil',
        'De la web p2',
      });
      expect((await env.almacen.leerCarpetas(1)).single.nombre, 'Web');
      expect((await env.almacen.leerTareas(1)).single.titulo, 'Tarea web');
      expect((await env.almacen.leerTags(1)).single.nombre, 'Urgente');
    });

    test('RecordatoriosService ignora de forma segura tarea.id < 0', () async {
      final env = _entorno(conRed: false);
      var programadas = 0;
      var canceladas = 0;
      final servicio = RecordatoriosService(
        apiClient: env.api,
        programar: (_) async => programadas++,
        cancelar: (_) async => canceladas++,
      );
      await servicio.actualizarTarea(
        const TareaDto(
          id: -1,
          titulo: 'Local',
          contenido: '',
          estado: EstadoTarea.pendiente,
          prioridad: PrioridadTarea.media,
          fechaVencimiento: '2026-12-20',
        ),
      );
      await servicio.cancelarTarea(-1);
      expect(programadas, 0);
      expect(canceladas, 0);
    });
  });

  group('Sesión y utilidades', () {
    test('sin red al abrir la app entra con el último usuario', () async {
      final almacenamiento = MemoriaAlmacenamientoSeguro();
      await almacenamiento.guardarRefreshToken('rt');
      await almacenamiento.guardarUsuario(jsonEncode(_ana.toJson()));
      final sesion = SesionStore(almacenamientoSeguro: almacenamiento);
      final redRefresh = _AdaptadorFalso((_) => null);
      final dio = Dio(BaseOptions(baseUrl: 'http://api'))
        ..httpClientAdapter = _AdaptadorFalso((_) => null);
      final dioRefresh = Dio(BaseOptions(baseUrl: 'http://api'))
        ..httpClientAdapter = redRefresh;
      final api = ApiClient(
        sesionStore: sesion,
        dio: dio,
        dioRefresh: dioRefresh,
      );

      expect(await AuthApi(apiClient: api).restaurarSesion(), isFalse);
      expect(sesion.isAutenticado, isTrue);
      expect(sesion.sinConexion, isTrue);
      expect(sesion.usuario?.nombre, 'Ana');
    });

    test('un refresh rechazado (401) no entra sin conexión', () async {
      final almacenamiento = MemoriaAlmacenamientoSeguro();
      await almacenamiento.guardarRefreshToken('rt');
      await almacenamiento.guardarUsuario(jsonEncode(_ana.toJson()));
      final sesion = SesionStore(almacenamientoSeguro: almacenamiento);
      final dio = Dio(BaseOptions(baseUrl: 'http://api'))
        ..httpClientAdapter = _AdaptadorFalso((_) => null);
      final dioRefresh = Dio(BaseOptions(baseUrl: 'http://api'))
        ..httpClientAdapter = _AdaptadorFalso(
          (_) => _json(401, <String, String>{'error': 'x'}),
        );
      final api = ApiClient(
        sesionStore: sesion,
        dio: dio,
        dioRefresh: dioRefresh,
      );

      expect(await AuthApi(apiClient: api).restaurarSesion(), isFalse);
      expect(sesion.isAutenticado, isFalse);
    });

    test('carpetasEnArbol recorre en profundidad con su nivel', () {
      const carpetas = <CarpetaDto>[
        CarpetaDto(id: 1, nombre: 'Viajes'),
        CarpetaDto(id: 3, nombre: 'Trabajo'),
        CarpetaDto(id: 2, nombre: 'Europa', padreId: 1),
      ];
      expect(
        carpetasEnArbol(carpetas).map((e) => '${e.nivel}:${e.carpeta.nombre}'),
        <String>['0:Viajes', '1:Europa', '0:Trabajo'],
      );
    });
  });
}
