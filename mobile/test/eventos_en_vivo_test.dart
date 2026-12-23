import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:cosmoflow_mobile/core/api/api_client.dart';
import 'package:cosmoflow_mobile/core/auth/almacenamiento_seguro.dart';
import 'package:cosmoflow_mobile/core/auth/sesion_store.dart';
import 'package:cosmoflow_mobile/core/auth/usuario_sesion.dart';
import 'package:cosmoflow_mobile/core/offline/conectividad_service.dart';
import 'package:cosmoflow_mobile/core/theme/tema_app.dart';
import 'package:cosmoflow_mobile/core/tiempo_real/analizador_sse.dart';
import 'package:cosmoflow_mobile/core/tiempo_real/eventos_en_vivo.dart';
import 'package:cosmoflow_mobile/modules/notificaciones/api/notificaciones_api.dart';
import 'package:cosmoflow_mobile/modules/notificaciones/pages/notificaciones_page.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

/// Cada petición a `/eventos` abre un stream que la prueba controla.
class _Servidor implements HttpClientAdapter {
  final List<StreamController<Uint8List>> conexiones = [];
  final List<String?> tokens = [];
  int estado = 200;
  bool caducado = false;
  int cerradas = 0;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    tokens.add(options.headers['Authorization'] as String?);
    final control = StreamController<Uint8List>(onCancel: () => cerradas++);
    conexiones.add(control);
    final status = caducado ? 401 : estado;
    caducado = false;
    return ResponseBody(control.stream, status);
  }

  void enviar(String texto) => conexiones.last.add(utf8.encode(texto));

  @override
  void close({bool force = false}) {}
}

const _ana = UsuarioSesion(
  id: 1,
  nombre: 'Ana',
  email: 'ana@cosmoflow.com',
  emailVerificado: true,
);
const _luis = UsuarioSesion(
  id: 2,
  nombre: 'Luis',
  email: 'luis@cosmoflow.com',
  emailVerificado: true,
);

/// `/auth/refresh` que siempre renueva.
Dio _dioRefresh() => Dio(BaseOptions(baseUrl: 'http://api'))
  ..interceptors.add(
    InterceptorsWrapper(
      onRequest: (o, h) => h.resolve(
        Response<Map<String, dynamic>>(
          requestOptions: o,
          data: <String, dynamic>{
            'accessToken': 'jwt-nuevo',
            'usuario': _ana.toJson(),
          },
        ),
      ),
    ),
  );

String _cambio(String recurso) =>
    'event: cambio\ndata: {"recurso":"$recurso"}\n\n';

/// Dio encadena temporizadores de duración cero.
Future<void> asentar(WidgetTester tester) async {
  for (var i = 0; i < 5; i++) {
    await tester.pump(const Duration(milliseconds: 1));
  }
}

void main() {
  group('AnalizadorSse', () {
    test('une trozos partidos a mitad de línea y de carácter', () {
      final analizador = AnalizadorSse();
      final bytes = utf8.encode(': latido ñ€\r\n\r\n${_cambio('notas')}');
      final recursos = <RecursoEnVivo>[];
      for (final byte in bytes) {
        recursos.addAll(analizador.agregar([byte]));
      }
      expect(recursos, [RecursoEnVivo.notas]);
    });

    test('admite CRLF y varios eventos en un trozo', () {
      final texto = '${_cambio('tareas')}${_cambio('recordatorios')}'
          .replaceAll('\n', '\r\n');
      expect(AnalizadorSse().agregar(utf8.encode(texto)), {
        RecursoEnVivo.tareas,
        RecursoEnVivo.recordatorios,
      });
    });

    test('ignora latidos, JSON inválido, otros eventos y recursos', () {
      const texto =
          ': latido\n\n'
          'event: cambio\ndata: {mal\n\n'
          'event: cambio\ndata: [1]\n\n'
          'event: cambio\ndata: {"recurso":"facturas"}\n\n'
          'event: otro\ndata: {"recurso":"notas"}\n\n'
          'event: cambio\ndata: {"recurso":"notas"}\n';
      expect(AnalizadorSse().agregar(utf8.encode(texto)), isEmpty);
    });
  });

  group('EventosEnVivo', () {
    late _Servidor servidor;
    late SesionStore sesion;
    late ConectividadService red;
    late EventosEnVivo eventos;
    late Map<RecursoEnVivo, int> antes;

    int avisos(RecursoEnVivo r) => EventosEnVivo.cambios[r]!.value - antes[r]!;

    Future<void> montar(
      WidgetTester tester, {
      int estado = 200,
      bool caducado = false,
    }) async {
      servidor = _Servidor()
        ..estado = estado
        ..caducado = caducado;
      sesion = SesionStore(almacenamientoSeguro: MemoriaAlmacenamientoSeguro())
        ..establecerSesion(accessToken: 'jwt-ana', usuario: _ana);
      await sesion.almacenamiento.guardarRefreshToken('refresh');
      red = ConectividadService(estadoInicial: true);
      final dio = Dio(BaseOptions(baseUrl: 'http://api'))
        ..httpClientAdapter = servidor;
      antes = {
        for (final r in RecursoEnVivo.values)
          r: EventosEnVivo.cambios[r]!.value,
      };
      eventos = EventosEnVivo(
        apiClient: ApiClient(
          sesionStore: sesion,
          dio: dio,
          dioRefresh: _dioRefresh(),
        ),
        conectividad: red,
      )..iniciar();
      addTearDown(eventos.dispose);
      await asentar(tester);
    }

    Future<void> segundos(WidgetTester tester, int s) async {
      await tester.pump(Duration(seconds: s));
      await asentar(tester);
    }

    testWidgets('ante un 401 renueva el token y abre el stream', (t) async {
      await montar(t, caducado: true);
      expect(servidor.tokens, ['Bearer jwt-ana', 'Bearer jwt-nuevo']);
      servidor.enviar(': latido\n\n');
      await segundos(t, 1);
      expect(avisos(RecursoEnVivo.notas), 1);
      eventos.dispose();
    });

    testWidgets('al conectar avisa de todo y agrupa las ráfagas', (t) async {
      await montar(t);
      expect(servidor.tokens, ['Bearer jwt-ana']);
      servidor.enviar(': latido\n\n');
      await segundos(t, 1);
      for (final r in RecursoEnVivo.values) {
        expect(avisos(r), 1, reason: r.name);
      }
      servidor.enviar(_cambio('tareas') * 3);
      servidor.enviar(_cambio('tareas'));
      await segundos(t, 1);
      expect(avisos(RecursoEnVivo.tareas), 2);
      expect(avisos(RecursoEnVivo.notas), 1);
      eventos.dispose();
    });

    testWidgets('la espera crece y vuelve a 5 s tras conectar bien', (t) async {
      await montar(t, estado: 503);
      expect(servidor.conexiones, hasLength(1));

      /// Segundos hasta el siguiente intento.
      Future<int> hastaReintentar() async {
        final antes = servidor.conexiones.length;
        var s = 0;
        while (servidor.conexiones.length == antes && s < 100) {
          await segundos(t, 1);
          s++;
        }
        return s;
      }

      // Cada espera lleva hasta un 20 % de variación al azar.
      for (final base in [5, 10, 20, 40, 60, 60]) {
        expect(await hastaReintentar(), inInclusiveRange(base, base * 1.2 + 1));
      }
      servidor.estado = 200;
      await hastaReintentar();
      // Un corte poco después de conectar no reinicia la espera.
      servidor.enviar(': latido\n\n');
      await segundos(t, 1);
      await servidor.conexiones.last.close();
      expect(await hastaReintentar(), inInclusiveRange(60, 73));
      // Tras 60 s conectada sin cortes, sí.
      for (var i = 0; i < 3; i++) {
        servidor.enviar(': latido\n\n');
        await segundos(t, 25);
      }
      await servidor.conexiones.last.close();
      expect(await hastaReintentar(), inInclusiveRange(5, 7));
      eventos.dispose();
    });

    testWidgets('si el servidor cierra enseguida no reconecta sin esperar', (
      t,
    ) async {
      await montar(t);
      await servidor.conexiones.last.close();
      await segundos(t, 4);
      expect(servidor.conexiones, hasLength(1));
      await segundos(t, 3);
      expect(servidor.conexiones, hasLength(2));
      eventos.dispose();
    });

    testWidgets('corta tras 60 s de silencio; el latido lo evita', (t) async {
      await montar(t);
      for (var i = 0; i < 4; i++) {
        servidor.enviar(': latido\n\n');
        await segundos(t, 25);
      }
      expect(servidor.cerradas, 0);
      await segundos(t, 40);
      expect(servidor.cerradas, 1);
      await segundos(t, 7);
      expect(servidor.conexiones, hasLength(2));
      eventos.dispose();
    });

    testWidgets('segundo plano y pérdida de red cortan sin reintentar', (
      t,
    ) async {
      await montar(t);
      eventos.didChangeAppLifecycleState(AppLifecycleState.inactive);
      expect(servidor.cerradas, 0);
      eventos.didChangeAppLifecycleState(AppLifecycleState.paused);
      await segundos(t, 120);
      expect(servidor.cerradas, 1);
      expect(servidor.conexiones, hasLength(1));
      eventos.didChangeAppLifecycleState(AppLifecycleState.resumed);
      await asentar(t);
      expect(servidor.conexiones, hasLength(2));
      red.marcarSinRed();
      await segundos(t, 120);
      expect(servidor.cerradas, 2);
      expect(servidor.conexiones, hasLength(2));
      red.marcarConRed();
      await asentar(t);
      expect(servidor.conexiones, hasLength(3));
      eventos.dispose();
    });

    testWidgets('cambiar de usuario o cerrar sesión corta la anterior', (
      t,
    ) async {
      await montar(t);
      sesion.establecerSesion(accessToken: 'jwt-ana-2', usuario: _ana);
      expect(servidor.cerradas, 0);
      sesion.establecerSesion(accessToken: 'jwt-luis', usuario: _luis);
      await asentar(t);
      expect(servidor.cerradas, 1);
      expect(servidor.tokens.last, 'Bearer jwt-luis');
      await sesion.limpiarSesion();
      await segundos(t, 120);
      expect(servidor.cerradas, 2);
      expect(servidor.conexiones, hasLength(2));
      eventos.dispose();
    });
  });

  testWidgets('la bandeja se recarga en silencio sin perder páginas', (
    t,
  ) async {
    final paginas = <int>[];
    var titulo = 'Antes';
    final dio = Dio(BaseOptions(baseUrl: 'http://api'))
      ..interceptors.add(
        InterceptorsWrapper(
          onRequest: (o, h) {
            final pagina = o.queryParameters['pagina'] as int;
            paginas.add(pagina);
            h.resolve(
              Response(
                requestOptions: o,
                data: <String, dynamic>{
                  'datos': [
                    {
                      'id': pagina,
                      'evento': 'asignacion',
                      'asunto': '$titulo $pagina',
                      'texto': '',
                      'leida': true,
                      'createdAt': '2026-01-01T00:00:00Z',
                    },
                  ],
                  'pagina': pagina,
                  'totalPaginas': 2,
                  'totalElementos': 2,
                  'noLeidas': 0,
                },
              ),
            );
          },
        ),
      );
    final sesion = SesionStore(
      almacenamientoSeguro: MemoriaAlmacenamientoSeguro(),
    )..establecerSesion(accessToken: 'jwt', usuario: _ana);
    await t.pumpWidget(
      MaterialApp(
        theme: TemaApp.claro,
        home: NotificacionesPage(
          sesionStore: sesion,
          notificacionesApi: NotificacionesApi(
            apiClient: ApiClient(sesionStore: sesion, dio: dio),
          ),
        ),
      ),
    );
    await t.pumpAndSettle();
    await t.tap(find.text('Cargar más'));
    await t.pumpAndSettle();
    paginas.clear();
    titulo = 'Después';

    NotificacionesApi.notificarCambioExterno();
    await t.pumpAndSettle();

    expect(paginas, [1, 2]);
    expect(find.textContaining('Después 1'), findsOneWidget);
    expect(find.textContaining('Después 2'), findsOneWidget);
    expect(find.text('Cargar más'), findsNothing);
  });
}
