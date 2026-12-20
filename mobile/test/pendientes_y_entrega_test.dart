import 'dart:convert';
import 'dart:typed_data';

import 'package:cosmoflow_mobile/core/api/api_client.dart';
import 'package:cosmoflow_mobile/core/auth/almacenamiento_seguro.dart';
import 'package:cosmoflow_mobile/core/auth/sesion_store.dart';
import 'package:cosmoflow_mobile/core/auth/usuario_sesion.dart';
import 'package:cosmoflow_mobile/core/theme/tema_app.dart';
import 'package:cosmoflow_mobile/modules/dashboard/pages/dashboard_page.dart';
import 'package:cosmoflow_mobile/modules/organizaciones/api/organizaciones_api.dart';
import 'package:cosmoflow_mobile/modules/organizaciones/services/contexto_organizacion_cache.dart';
import 'package:cosmoflow_mobile/modules/tareas/acciones_tarea.dart';
import 'package:cosmoflow_mobile/modules/tareas/api/tareas_api.dart';
import 'package:cosmoflow_mobile/modules/tareas/models/tarea_model.dart';
import 'package:cosmoflow_mobile/modules/tareas/pages/tarea_detalle_page.dart';
import 'package:cosmoflow_mobile/modules/tareas/widgets/boton_accion_tarea.dart';
import 'package:cosmoflow_mobile/modules/tareas/widgets/tarea_fila.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

class _RegistroPeticion {
  const _RegistroPeticion({
    required this.method,
    required this.path,
    required this.query,
    this.data,
  });

  final String method;
  final String path;
  final Map<String, dynamic> query;
  final dynamic data;
}

class _FakeTareasPendientesAdapter implements HttpClientAdapter {
  _FakeTareasPendientesAdapter();

  final int yoId = 7;
  final List<_RegistroPeticion> peticiones = <_RegistroPeticion>[];

  final List<Map<String, dynamic>> _tareas = <Map<String, dynamic>>[
    <String, dynamic>{
      'id': 1,
      'titulo': 'Llamar al dentista',
      'contenido': '',
      'estado': 'pendiente',
      'prioridad': 'media',
      'responsableIds': <int>[],
      'revisorIds': <int>[],
    },
    <String, dynamic>{
      'id': 2,
      'titulo': 'Diseñar pantalla de perfil',
      'contenido': '',
      'estado': 'en_progreso',
      'prioridad': 'alta',
      'organizacionId': 10,
      'equipoId': 20,
      'responsableIds': <int>[7],
      'revisorIds': <int>[99],
    },
    <String, dynamic>{
      'id': 3,
      'titulo': 'Revisar PR de notificaciones',
      'contenido': '',
      'estado': 'en_revision',
      'prioridad': 'alta',
      'organizacionId': 10,
      'proyectoId': 30,
      'responsableIds': <int>[99],
      'revisorIds': <int>[7],
    },
    <String, dynamic>{
      'id': 4,
      'titulo': 'Informe trimestral enviado',
      'contenido': '',
      'estado': 'en_revision',
      'prioridad': 'media',
      'organizacionId': 10,
      'equipoId': 20,
      'responsableIds': <int>[7],
      'revisorIds': <int>[99],
    },
  ];

  ResponseBody _okJson(Object data) => ResponseBody.fromString(
    jsonEncode(data),
    200,
    headers: <String, List<String>>{
      Headers.contentTypeHeader: <String>['application/json'],
    },
  );

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    peticiones.add(
      _RegistroPeticion(
        method: options.method,
        path: options.path,
        query: Map<String, dynamic>.from(options.queryParameters),
        data: options.data,
      ),
    );

    if (options.method == 'GET' && options.path == '/tareas/pendientes') {
      final sinRevision =
          options.queryParameters['sinRevision'] == true ||
          options.queryParameters['sinRevision'] == 'true';
      final datos = _tareas
          .where((t) {
            final estado = t['estado'] as String;
            if (sinRevision) {
              return estado == 'pendiente' || estado == 'en_progreso';
            }
            return estado == 'pendiente' ||
                estado == 'en_progreso' ||
                estado == 'en_revision';
          })
          .toList(growable: false);
      return _okJson(<String, dynamic>{
        'datos': datos,
        'pagina': 1,
        'totalPaginas': 1,
        'totalElementos': datos.length,
      });
    }

    if (options.method == 'GET' && options.path == '/tareas') {
      final porRevisar =
          options.queryParameters['porRevisar'] == true ||
          options.queryParameters['porRevisar'] == 'true';
      final asignadas =
          options.queryParameters['asignadas'] == true ||
          options.queryParameters['asignadas'] == 'true';
      final estado = options.queryParameters['estado'] as String?;

      final datos = _tareas
          .where((t) {
            if (porRevisar) {
              final revisores =
                  (t['revisorIds'] as List<dynamic>? ?? const <dynamic>[])
                      .cast<int>();
              return t['estado'] == 'en_revision' && revisores.contains(yoId);
            }
            if (asignadas && estado == 'en_revision') {
              final responsables =
                  (t['responsableIds'] as List<dynamic>? ?? const <dynamic>[])
                      .cast<int>();
              return t['estado'] == 'en_revision' &&
                  responsables.contains(yoId);
            }
            if (estado != null) {
              return t['estado'] == estado;
            }
            return true;
          })
          .toList(growable: false);

      return _okJson(<String, dynamic>{
        'datos': datos,
        'pagina': 1,
        'totalPaginas': 1,
        'totalElementos': datos.length,
      });
    }

    if (options.method == 'GET' && options.path.startsWith('/tareas/')) {
      final id = int.parse(options.path.split('/').last);
      final tarea = _tareas.firstWhere((t) => t['id'] == id);
      return _okJson(tarea);
    }

    if (options.method == 'PUT' && options.path.startsWith('/tareas/')) {
      final id = int.parse(options.path.split('/').last);
      final body = options.data as Map<String, dynamic>;
      final idx = _tareas.indexWhere((t) => t['id'] == id);
      final actual = Map<String, dynamic>.from(_tareas[idx]);
      final estadoSolicitado = body['estado'] as String?;
      if (estadoSolicitado == 'completada') {
        final equipoId = actual['equipoId'];
        final proyectoId = actual['proyectoId'];
        final revisores = (actual['revisorIds'] as List<dynamic>).cast<int>();
        final tieneRev = equipoId != null || proyectoId != null;
        if (actual['estado'] != 'en_revision' &&
            tieneRev &&
            !revisores.contains(yoId)) {
          actual['estado'] = 'en_revision';
        } else {
          actual['estado'] = 'completada';
        }
      } else if (estadoSolicitado != null) {
        actual['estado'] = estadoSolicitado;
      }
      _tareas[idx] = actual;
      return _okJson(actual);
    }

    if (options.method == 'GET' && options.path == '/organizaciones/10') {
      return _okJson(<String, dynamic>{
        'id': 10,
        'nombre': 'Acme',
        'slug': 'acme',
      });
    }

    if (options.method == 'GET' &&
        options.path == '/organizaciones/10/equipos') {
      return _okJson(<Map<String, dynamic>>[
        <String, dynamic>{
          'id': 20,
          'organizacionId': 10,
          'nombre': 'Diseño',
          'miembroIds': <int>[7, 99],
        },
      ]);
    }

    if (options.method == 'GET' &&
        options.path == '/organizaciones/10/proyectos') {
      return _okJson(<Map<String, dynamic>>[
        <String, dynamic>{
          'id': 30,
          'organizacionId': 10,
          'nombre': 'App móvil',
          'miembroIds': <int>[7, 99],
        },
      ]);
    }

    if (options.method == 'GET' &&
        options.path == '/organizaciones/10/miembros') {
      return _okJson(<Map<String, dynamic>>[
        <String, dynamic>{
          'usuarioId': 7,
          'nombre': 'Ana',
          'email': 'ana@dev.com',
          'rol': 'miembro',
        },
        <String, dynamic>{
          'usuarioId': 99,
          'nombre': 'Carlos',
          'email': 'carlos@dev.com',
          'rol': 'admin',
        },
      ]);
    }

    return ResponseBody.fromString('{"error":"No encontrado"}', 404);
  }

  @override
  void close({bool force = false}) {}
}

SesionStore _crearSesion({int id = 7}) {
  final sesion = SesionStore(
    almacenamientoSeguro: MemoriaAlmacenamientoSeguro(),
  );
  sesion.establecerSesion(
    accessToken: 'token',
    usuario: UsuarioSesion(
      id: id,
      email: 'ana@dev.com',
      nombre: 'Ana',
      emailVerificado: true,
    ),
  );
  sesion.establecerPermisos(const <String>{
    'tareas:leer',
    'tareas:crear',
    'tareas:actualizar',
  });
  return sesion;
}

ApiClient _crearApiClient(
  SesionStore sesion,
  _FakeTareasPendientesAdapter adapter,
) {
  final dio = Dio(BaseOptions(baseUrl: 'http://localhost:3000/api'))
    ..httpClientAdapter = adapter;
  return ApiClient(sesionStore: sesion, dio: dio);
}

Widget _envolver(Widget child, {double ancho = 412, double escalaTexto = 1.0}) {
  return MediaQuery(
    data: MediaQueryData(
      size: Size(ancho, 800),
      textScaler: TextScaler.linear(escalaTexto),
    ),
    child: MaterialApp(theme: TemaApp.claro, home: child),
  );
}

void main() {
  test('TareaDto parsea revisorIds y calcula entrega/revisión como la web', () {
    final personal = TareaDto.fromJson(<String, dynamic>{
      'id': 1,
      'titulo': 'Personal',
      'contenido': '',
      'estado': 'pendiente',
      'prioridad': 'media',
    });
    expect(personal.revisorIds, isEmpty);
    expect(personal.tieneRevision, isFalse);
    expect(personal.debeEntregarsePara(7), isFalse);

    final deEquipoAjena = TareaDto.fromJson(<String, dynamic>{
      'id': 2,
      'titulo': 'Equipo',
      'contenido': '',
      'estado': 'en_progreso',
      'prioridad': 'alta',
      'organizacionId': 1,
      'equipoId': 2,
      'revisorIds': <int>[99],
    });
    expect(deEquipoAjena.revisorIds, <int>[99]);
    expect(deEquipoAjena.tieneRevision, isTrue);
    expect(deEquipoAjena.esRevisor(7), isFalse);
    expect(deEquipoAjena.esRevisor(99), isTrue);
    expect(deEquipoAjena.debeEntregarsePara(7), isTrue);
    expect(deEquipoAjena.debeEntregarsePara(99), isFalse);

    final deOrgSinEquipoNiProyecto = TareaDto.fromJson(<String, dynamic>{
      'id': 3,
      'titulo': 'Solo org',
      'contenido': '',
      'estado': 'pendiente',
      'prioridad': 'baja',
      'organizacionId': 1,
      'revisorIds': <int>[99],
    });
    expect(deOrgSinEquipoNiProyecto.tieneRevision, isFalse);
    expect(deOrgSinEquipoNiProyecto.debeEntregarsePara(7), isFalse);
  });

  test('TareasApi envía los filtros exactos de Por hacer, Por revisar, Esperando revisión y Todas', () async {
    final adapter = _FakeTareasPendientesAdapter();
    final apiClient = _crearApiClient(_crearSesion(), adapter);
    final api = TareasApi(apiClient: apiClient);

    final porHacer = await api.obtenerPendientes(sinRevision: true, limite: 20);
    final porRevisar = await api.obtenerPorRevisar();
    final esperando = await api.obtenerEsperandoRevision();
    await api.obtenerPendientes(sinRevision: true, limite: 20, todas: true);

    expect(
      porHacer.datos.any((t) => t.estado == EstadoTarea.enRevision),
      isFalse,
    );
    expect(porHacer.datos.map((t) => t.id), <int>[1, 2]);
    expect(porRevisar.datos.map((t) => t.id), <int>[3]);
    expect(esperando.datos.map((t) => t.id), <int>[4]);

    expect(adapter.peticiones[0].path, '/tareas/pendientes');
    expect(adapter.peticiones[0].query['sinRevision'], isTrue);
    expect(adapter.peticiones[1].path, '/tareas');
    expect(adapter.peticiones[1].query['porRevisar'], isTrue);
    expect(adapter.peticiones[2].path, '/tareas');
    expect(adapter.peticiones[2].query['asignadas'], isTrue);
    expect(adapter.peticiones[2].query['estado'], 'en_revision');
    expect(adapter.peticiones[0].query.containsKey('todas'), isFalse);
    expect(adapter.peticiones[3].path, '/tareas/pendientes');
    expect(adapter.peticiones[3].query['todas'], isTrue);
  });

  testWidgets(
    'DashboardPage separa Pendientes en Por hacer, Por revisar y Esperando revisión y permite Entregar, Aprobar y Devolver',
    (tester) async {
      final adapter = _FakeTareasPendientesAdapter();
      final sesion = _crearSesion();
      final apiClient = _crearApiClient(sesion, adapter);
      final api = TareasApi(apiClient: apiClient);

      await tester.pumpWidget(
        _envolver(
          DashboardPage(
            sesionStore: sesion,
            tareasApi: api,
            organizacionesApi: OrganizacionesApi(apiClient: apiClient),
          ),
          ancho: 360,
          escalaTexto: 1.3,
        ),
      );
      await tester.pumpAndSettle();

      // Pestañas con conteos exactos de la web
      expect(find.text('Por hacer (2)'), findsOneWidget);
      expect(find.text('Por revisar (1)'), findsOneWidget);
      expect(find.text('Esperando revisión (1)'), findsOneWidget);

      // En «Por hacer» no aparecen tareas en revisión
      expect(find.text('Llamar al dentista'), findsOneWidget);
      expect(find.text('Diseñar pantalla de perfil'), findsOneWidget);
      expect(find.text('Revisar PR de notificaciones'), findsNothing);
      expect(find.text('Informe trimestral enviado'), findsNothing);

      // En reposo ninguna fila muestra botones ni círculos de acción; todo se desliza
      expect(find.text('Entregar'), findsNothing);
      expect(find.text('Completar'), findsNothing);
      final filaEquipo = find.ancestor(
        of: find.text('Diseñar pantalla de perfil'),
        matching: find.byType(TareaFila),
      );
      await tester.drag(filaEquipo, const Offset(300, 0));
      await tester.pumpAndSettle();
      await tester.pump(const Duration(milliseconds: 300));
      await tester.pumpAndSettle();

      expect(find.text('Por hacer (1)'), findsOneWidget);
      expect(find.text('Esperando revisión (2)'), findsOneWidget);
      expect(
        find.text('«Diseñar pantalla de perfil» enviada a revisión'),
        findsOneWidget,
      );

      // La tarea personal también se desliza hacia la derecha para completarse
      final filaPersonal = find.ancestor(
        of: find.text('Llamar al dentista'),
        matching: find.byType(TareaFila),
      );
      await tester.drag(filaPersonal, const Offset(300, 0));
      await tester.pumpAndSettle();
      await tester.pump(const Duration(milliseconds: 300));
      await tester.pumpAndSettle();

      expect(find.text('Por hacer'), findsOneWidget);
      expect(find.text('«Llamar al dentista» completada'), findsOneWidget);

      // Cambiar a pestaña «Por revisar»
      await tester.tap(find.text('Por revisar (1)'));
      await tester.pumpAndSettle();

      expect(find.text('Revisar PR de notificaciones'), findsOneWidget);
      expect(find.text('Acme · App móvil'), findsOneWidget);
      expect(find.text('Carlos'), findsOneWidget);
      expect(find.text('Devolver'), findsOneWidget);
      expect(find.text('Aprobar'), findsOneWidget);

      // Probar «Aprobar»
      await tester.tap(find.text('Aprobar'));
      await tester.pumpAndSettle();

      expect(find.text('Por revisar'), findsOneWidget);
      expect(find.text('Nada por revisar'), findsOneWidget);

      // Cambiar a pestaña «Esperando revisión»
      await tester.tap(find.text('Esperando revisión (2)'));
      await tester.pumpAndSettle();

      expect(find.text('Informe trimestral enviado'), findsOneWidget);
      expect(find.text('Diseñar pantalla de perfil'), findsOneWidget);
      expect(find.text('Acme · Diseño'), findsNWidgets(2));
      expect(find.text('Ana'), findsNWidgets(2));
      expect(find.text('En revisión'), findsNWidgets(2));
      final botonesEnRevision = tester
          .widgetList<OutlinedButton>(
            find.ancestor(
              of: find.text('En revisión'),
              matching: find.byType(OutlinedButton),
            ),
          )
          .toList();
      expect(botonesEnRevision, hasLength(2));
      expect(botonesEnRevision.every((b) => b.onPressed == null), isTrue);
      expect(find.text('Aprobar'), findsNothing);
      expect(find.text('Devolver'), findsNothing);
      expect(find.text('Entregar'), findsNothing);

      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('DashboardPage permite Devolver una tarea en «Por revisar»', (
    tester,
  ) async {
    final adapter = _FakeTareasPendientesAdapter();
    final sesion = _crearSesion();
    final apiClient = _crearApiClient(sesion, adapter);
    final api = TareasApi(apiClient: apiClient);

    await tester.pumpWidget(
      _envolver(DashboardPage(sesionStore: sesion, tareasApi: api)),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text('Por revisar (1)'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Devolver'));
    await tester.pumpAndSettle();

    final put = adapter.peticiones.lastWhere((p) => p.method == 'PUT');
    expect(put.path, '/tareas/3');
    expect((put.data as Map<String, dynamic>)['estado'], 'en_progreso');
    expect(
      find.text('«Revisar PR de notificaciones» devuelta'),
      findsOneWidget,
    );
  });

  testWidgets(
    'BotonAccionTarea y TareaDetallePage muestran Entregar, Marcar como completada, Reabrir, Aprobar/Devolver y En revisión',
    (tester) async {
      // 1) BotonAccionTarea en cada estado
      const tareaEntrega = TareaDto(
        id: 10,
        titulo: 'Con revisión',
        contenido: '',
        estado: EstadoTarea.pendiente,
        prioridad: PrioridadTarea.media,
        organizacionId: 1,
        equipoId: 2,
        revisorIds: <int>[99],
      );
      await tester.pumpWidget(
        _envolver(
          Scaffold(
            body: BotonAccionTarea(
              tarea: tareaEntrega,
              yoId: 7,
              puedeActualizar: true,
              onAlternarCompletada: () {},
              onCambiarEstado: (_) {},
            ),
          ),
        ),
      );
      expect(find.text('Entregar'), findsOneWidget);

      await tester.pumpWidget(
        _envolver(
          Scaffold(
            body: BotonAccionTarea(
              tarea: tareaEntrega,
              yoId: 99,
              puedeActualizar: true,
              onAlternarCompletada: () {},
              onCambiarEstado: (_) {},
            ),
          ),
        ),
      );
      expect(find.text('Marcar como completada'), findsOneWidget);

      const tareaEnRevision = TareaDto(
        id: 11,
        titulo: 'En revisión',
        contenido: '',
        estado: EstadoTarea.enRevision,
        prioridad: PrioridadTarea.media,
        organizacionId: 1,
        equipoId: 2,
        revisorIds: <int>[99],
      );
      await tester.pumpWidget(
        _envolver(
          Scaffold(
            body: BotonAccionTarea(
              tarea: tareaEnRevision,
              yoId: 99,
              puedeActualizar: true,
              onAlternarCompletada: () {},
              onCambiarEstado: (_) {},
            ),
          ),
        ),
      );
      expect(find.text('Devolver'), findsOneWidget);
      expect(find.text('Aprobar'), findsOneWidget);

      await tester.pumpWidget(
        _envolver(
          Scaffold(
            body: BotonAccionTarea(
              tarea: tareaEnRevision,
              yoId: 7,
              puedeActualizar: true,
              onAlternarCompletada: () {},
              onCambiarEstado: (_) {},
            ),
          ),
        ),
      );
      expect(find.text('En revisión'), findsOneWidget);

      // 2) Integración en TareaDetallePage al pulsar Entregar
      final adapter = _FakeTareasPendientesAdapter();
      final sesion = _crearSesion();
      final apiClient = _crearApiClient(sesion, adapter);
      final api = TareasApi(apiClient: apiClient);

      await tester.pumpWidget(
        _envolver(
          TareaDetallePage(
            id: 2,
            acciones: AccionesTarea(sesionStore: sesion, tareasApi: api),
            cargarComentarios: false,
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Entregar'), findsOneWidget);
      await tester.tap(find.text('Entregar'));
      await tester.pumpAndSettle();

      expect(find.text('En revisión'), findsWidgets);
    },
  );

  testWidgets(
    'TareaFila con ubicación larga revela Entregar al deslizar y no desborda a 360 dp',
    (tester) async {
      const tarea = TareaDto(
        id: 50,
        titulo: 'Demo móvil: pendiente por entregar con título largo',
        contenido: '',
        estado: EstadoTarea.pendiente,
        prioridad: PrioridadTarea.alta,
        organizacionId: 2,
        equipoId: 1,
        revisorIds: <int>[1],
      );
      const ubicacion = UbicacionTarea(
        organizacionId: 2,
        organizacionNombre: 'Veamos si funciona con nombre largo',
        equipoId: 1,
        equipoNombre: 'Equipo Demo Extendido',
      );

      await tester.pumpWidget(
        _envolver(
          Scaffold(
            body: TareaFila(
              tarea: tarea,
              yoId: 3,
              ubicacion: ubicacion,
              mostrarEstado: false,
              onTap: () {},
              onAlternarCompletada: () {},
              onAlternarFijada: () {},
            ),
          ),
          ancho: 360,
          escalaTexto: 1.3,
        ),
      );

      expect(find.byType(Dismissible), findsOneWidget);
      expect(find.text('Entregar'), findsNothing);

      // Al iniciar el deslizamiento hacia la derecha, aparece el fondo «Entregar»
      await tester.fling(find.byType(TareaFila), const Offset(80, 0), 10);
      await tester.pump();
      expect(find.text('Entregar'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );
}
