import 'dart:convert';
import 'dart:typed_data';

import 'package:cosmoflow_mobile/core/api/api_client.dart';
import 'package:cosmoflow_mobile/core/auth/almacenamiento_seguro.dart';
import 'package:cosmoflow_mobile/core/auth/sesion_store.dart';
import 'package:cosmoflow_mobile/core/auth/usuario_sesion.dart';
import 'package:cosmoflow_mobile/core/theme/tema_app.dart';
import 'package:cosmoflow_mobile/core/utils/wikilinks.dart';
import 'package:cosmoflow_mobile/modules/notas/api/notas_api.dart';
import 'package:cosmoflow_mobile/modules/notas/pages/nota_detalle_page.dart';
import 'package:cosmoflow_mobile/modules/notas/pages/wikilink_page.dart';
import 'package:cosmoflow_mobile/modules/perfil/api/perfil_api.dart';
import 'package:cosmoflow_mobile/modules/perfil/pages/conexiones_page.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

class _PeticionRegistrada {
  const _PeticionRegistrada({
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

class _FakeParidadAdapter implements HttpClientAdapter {
  final List<_PeticionRegistrada> peticiones = <_PeticionRegistrada>[];

  final Map<int, Map<String, dynamic>> notas = <int, Map<String, dynamic>>{
    1: <String, dynamic>{
      'id': 1,
      'titulo': 'Plan de lanzamiento',
      'contenido': 'Ver [[Checklist de QA|el checklist]] y [[Nota nueva]].',
      'isFijada': false,
      'tagIds': <int>[],
      'updatedAt': '2026-12-10T10:00:00.000Z',
    },
    2: <String, dynamic>{
      'id': 2,
      'titulo': 'Checklist de QA',
      'contenido': 'Pruebas completas.',
      'isFijada': false,
      'tagIds': <int>[],
    },
  };

  final List<Map<String, dynamic>> versionesNota1 = <Map<String, dynamic>>[
    <String, dynamic>{
      'id': 10,
      'titulo': 'Plan inicial',
      'editadaEn': '2026-12-09T09:30:00.000Z',
      'contenido': 'Borrador original del plan.',
    },
  ];

  final List<Map<String, dynamic>> enlacesEntrantesNota1 =
      <Map<String, dynamic>>[
        <String, dynamic>{'id': 2, 'titulo': 'Checklist de QA'},
      ];

  final List<Map<String, dynamic>> tokens = <Map<String, dynamic>>[
    <String, dynamic>{
      'id': 1,
      'nombre': 'Claude',
      'pista': 'a1b2',
      'createdAt': '2026-11-04T10:00:00.000Z',
      'ultimoUsoEn': '2026-12-19T12:00:00.000Z',
      'esConexion': true,
      'alcances': null,
    },
    <String, dynamic>{
      'id': 2,
      'nombre': 'Script CI',
      'pista': '9z8y',
      'createdAt': '2026-11-10T10:00:00.000Z',
      'ultimoUsoEn': null,
      'esConexion': false,
      'alcances': <String>['tareas:leer'],
    },
  ];

  ResponseBody _okJson(Object data, {int status = 200}) =>
      ResponseBody.fromString(
        jsonEncode(data),
        status,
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
      _PeticionRegistrada(
        method: options.method,
        path: options.path,
        query: Map<String, dynamic>.from(options.queryParameters),
        data: options.data,
      ),
    );

    if (options.method == 'GET' && options.path == '/notas') {
      final titulo = options.queryParameters['titulo'] as String?;
      final coincidencias = notas.values
          .where((n) => titulo == null || n['titulo'] == titulo)
          .toList(growable: false);
      return _okJson(<String, dynamic>{
        'datos': coincidencias,
        'pagina': 1,
        'totalPaginas': 1,
        'totalElementos': coincidencias.length,
      });
    }

    if (options.method == 'POST' && options.path == '/notas') {
      final body = options.data as Map<String, dynamic>;
      final nueva = <String, dynamic>{
        'id': 3,
        'titulo': body['titulo'],
        'contenido': body['contenido'] ?? '',
        'isFijada': false,
        'tagIds': <int>[],
      };
      notas[3] = nueva;
      return _okJson(nueva, status: 201);
    }

    if (options.method == 'GET' && options.path == '/notas/1/versiones') {
      return _okJson(
        versionesNota1
            .map(
              (v) => <String, dynamic>{
                'id': v['id'],
                'titulo': v['titulo'],
                'editadaEn': v['editadaEn'],
              },
            )
            .toList(growable: false),
      );
    }

    if (options.method == 'GET' && options.path == '/notas/1/versiones/10') {
      return _okJson(versionesNota1.first);
    }

    if (options.method == 'POST' &&
        options.path == '/notas/1/versiones/10/restaurar') {
      notas[1] = <String, dynamic>{
        ...notas[1]!,
        'titulo': 'Plan inicial',
        'contenido': 'Borrador original del plan.',
      };
      return _okJson(notas[1]!);
    }

    if (options.method == 'GET' &&
        options.path == '/notas/1/enlaces-entrantes') {
      return _okJson(enlacesEntrantesNota1);
    }

    if (options.method == 'GET' &&
        options.path.endsWith('/enlaces-entrantes')) {
      return _okJson(const <Map<String, dynamic>>[]);
    }

    if (options.method == 'GET' && options.path.startsWith('/notas/')) {
      final segmentos = options.path.split('/');
      if (segmentos.length == 3) {
        final id = int.tryParse(segmentos.last);
        if (id != null && notas.containsKey(id)) {
          return _okJson(notas[id]!);
        }
      }
      if (options.path.endsWith('/adjuntos')) {
        return _okJson(const <Map<String, dynamic>>[]);
      }
    }

    if (options.method == 'GET' && options.path == '/tokens-personales') {
      return _okJson(tokens);
    }

    if (options.method == 'POST' && options.path == '/tokens-personales') {
      final body = options.data as Map<String, dynamic>;
      final nuevo = <String, dynamic>{
        'id': 3,
        'nombre': body['nombre'],
        'pista': 'f3e4',
        'createdAt': '2026-12-19T18:00:00.000Z',
        'ultimoUsoEn': null,
        'esConexion': false,
        'alcances': null,
      };
      tokens.add(nuevo);
      return _okJson(<String, dynamic>{
        ...nuevo,
        'token': 'cf_pat_secreto_123456',
      }, status: 201);
    }

    if (options.method == 'PUT' &&
        options.path.startsWith('/tokens-personales/') &&
        options.path.endsWith('/alcances')) {
      final id = int.parse(options.path.split('/')[2]);
      final body = options.data as Map<String, dynamic>;
      final idx = tokens.indexWhere((t) => t['id'] == id);
      tokens[idx] = <String, dynamic>{
        ...tokens[idx],
        'alcances': body['alcances'],
      };
      return ResponseBody.fromString('', 204);
    }

    if (options.method == 'DELETE' &&
        options.path.startsWith('/tokens-personales/')) {
      final id = int.parse(options.path.split('/').last);
      tokens.removeWhere((t) => t['id'] == id);
      return ResponseBody.fromString('', 204);
    }

    return ResponseBody.fromString('{"error":"No encontrado"}', 404);
  }

  @override
  void close({bool force = false}) {}
}

SesionStore _crearSesion() {
  final sesion = SesionStore(
    almacenamientoSeguro: MemoriaAlmacenamientoSeguro(),
  );
  sesion.establecerSesion(
    accessToken: 'token',
    usuario: const UsuarioSesion(
      id: 7,
      email: 'ana@dev.com',
      nombre: 'Ana',
      emailVerificado: true,
    ),
  );
  sesion.establecerPermisos(const <String>{
    'notas:leer',
    'notas:crear',
    'notas:actualizar',
    'notas:eliminar',
  });
  return sesion;
}

ApiClient _crearApiClient(SesionStore sesion, _FakeParidadAdapter adapter) {
  final dio = Dio(BaseOptions(baseUrl: 'https://app.cosmoflow.mx/api'))
    ..httpClientAdapter = adapter;
  return ApiClient(sesionStore: sesion, dio: dio);
}

Widget _envolver(Widget child, {double ancho = 412, double escala = 1.0}) {
  return MediaQuery(
    data: MediaQueryData(
      size: Size(ancho, 820),
      textScaler: TextScaler.linear(escala),
    ),
    child: MaterialApp(theme: TemaApp.claro, home: child),
  );
}

void main() {
  test('convertirWikilinks transforma wikilinks fuera de código e ignora embebidos', () {
    const md =
        'Ir a [[Mi Nota]], ver [[Otra#Sección|alias]] y `[[en codigo]]` y ![[foto.png]]';
    final convertido = convertirWikilinks(md);
    expect(convertido, contains('[Mi Nota](wikilink:Mi%20Nota)'));
    expect(convertido, contains('[alias](wikilink:Otra%23Secci%C3%B3n)'));
    expect(convertido, contains('`[[en codigo]]`'));
    expect(convertido, contains('![[foto.png]]'));
    expect(tituloDeWikilink('wikilink:Otra%23Secci%C3%B3n'), 'Otra');
  });

  testWidgets(
    'NotaDetallePage muestra enlaces entrantes y permite ver y restaurar una versión anterior',
    (tester) async {
      final adapter = _FakeParidadAdapter();
      final sesion = _crearSesion();
      final notasApi = NotasApi(apiClient: _crearApiClient(sesion, adapter));

      await tester.pumpWidget(
        _envolver(
          NotaDetallePage(id: 1, sesionStore: sesion, notasApi: notasApi),
          ancho: 360,
          escala: 1.3,
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Plan de lanzamiento'), findsOneWidget);
      expect(find.text('Enlazada desde'), findsOneWidget);
      expect(find.text('Checklist de QA'), findsOneWidget);

      // Abrir menú ⋮ → Historial de versiones
      await tester.tap(find.byIcon(LucideIcons.ellipsisVertical));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Historial de versiones'));
      await tester.pumpAndSettle();

      expect(find.text('Versiones guardadas'), findsOneWidget);
      expect(find.text('Plan inicial'), findsOneWidget);

      // Abrir la versión y restaurarla
      await tester.tap(find.text('Plan inicial'));
      await tester.pumpAndSettle();
      expect(find.text('Borrador original del plan.'), findsOneWidget);

      await tester.tap(find.text('Restaurar'));
      await tester.pumpAndSettle();
      await tester.tap(
        find.descendant(
          of: find.byType(AlertDialog),
          matching: find.text('Restaurar'),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Plan inicial'), findsOneWidget);
      expect(find.text('Borrador original del plan.'), findsOneWidget);
      expect(
        adapter.peticiones.any(
          (p) =>
              p.method == 'POST' && p.path == '/notas/1/versiones/10/restaurar',
        ),
        isTrue,
      );
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'WikilinkPage abre nota existente y ofrece crear nota inexistente',
    (tester) async {
      final adapter = _FakeParidadAdapter();
      final sesion = _crearSesion();
      final notasApi = NotasApi(apiClient: _crearApiClient(sesion, adapter));

      final routerExistente = GoRouter(
        initialLocation: '/notas/enlace?titulo=Checklist%20de%20QA',
        routes: <RouteBase>[
          GoRoute(
            path: '/notas/enlace',
            builder: (_, state) => WikilinkPage(
              titulo: state.uri.queryParameters['titulo'] ?? '',
              sesionStore: sesion,
              notasApi: notasApi,
            ),
          ),
          GoRoute(
            path: '/notas/:id',
            builder: (_, state) => NotaDetallePage(
              id: int.parse(state.pathParameters['id']!),
              sesionStore: sesion,
              notasApi: notasApi,
            ),
          ),
        ],
      );

      await tester.pumpWidget(
        MaterialApp.router(theme: TemaApp.claro, routerConfig: routerExistente),
      );
      await tester.pumpAndSettle();
      expect(find.text('Checklist de QA'), findsOneWidget);
      expect(find.text('Pruebas completas.'), findsOneWidget);

      // Caso inexistente: ofrece crear y abre la nota creada
      final routerNuevo = GoRouter(
        initialLocation: '/notas/enlace?titulo=Nota%20nueva',
        routes: <RouteBase>[
          GoRoute(
            path: '/notas/enlace',
            builder: (_, state) => WikilinkPage(
              titulo: state.uri.queryParameters['titulo'] ?? '',
              sesionStore: sesion,
              notasApi: notasApi,
            ),
          ),
          GoRoute(
            path: '/notas/:id',
            builder: (_, state) => NotaDetallePage(
              id: int.parse(state.pathParameters['id']!),
              sesionStore: sesion,
              notasApi: notasApi,
            ),
          ),
        ],
      );

      await tester.pumpWidget(
        MaterialApp.router(theme: TemaApp.claro, routerConfig: routerNuevo),
      );
      await tester.pumpAndSettle();

      expect(find.text('No hay ninguna nota «Nota nueva»'), findsOneWidget);
      await tester.tap(find.text('Crear «Nota nueva»'));
      await tester.pumpAndSettle();

      expect(find.text('Nota nueva'), findsOneWidget);
      expect(
        adapter.peticiones.any((p) => p.method == 'POST' && p.path == '/notas'),
        isTrue,
      );
    },
  );

  testWidgets(
    'ConexionesPage lista tokens/MCP, crea token, edita alcances y revoca sin overflow a 360 dp',
    (tester) async {
      final adapter = _FakeParidadAdapter();
      final sesion = _crearSesion();
      final perfilApi = PerfilApi(apiClient: _crearApiClient(sesion, adapter));

      await tester.pumpWidget(
        _envolver(
          ConexionesPage(perfilApi: perfilApi),
          ancho: 360,
          escala: 1.3,
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('https://app.cosmoflow.mx/mcp'), findsOneWidget);
      expect(find.text('Claude'), findsOneWidget);
      expect(find.text('MCP'), findsOneWidget);
      expect(find.text('Script CI'), findsOneWidget);
      expect(find.text('Acceso completo'), findsOneWidget);
      expect(find.text('Permisos limitados (1)'), findsOneWidget);

      // 1) Crear nuevo token personal
      await tester.tap(find.text('Nuevo token'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextFormField), 'Mi CLI');
      await tester.tap(find.text('Crear token'));
      await tester.pumpAndSettle();

      expect(find.text('cf_pat_secreto_123456'), findsOneWidget);
      expect(find.text('Mi CLI'), findsOneWidget);
      await tester.tap(find.text('Ya lo he guardado'));
      await tester.pumpAndSettle();

      // 2) Editar alcances del token Script CI → cambiar a Acceso completo
      final botonesPermisos = find.text('Permisos');
      await tester.scrollUntilVisible(
        botonesPermisos.at(1),
        120,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.drag(find.byType(ListView).first, const Offset(0, -140));
      await tester.pumpAndSettle();
      await tester.tap(botonesPermisos.at(1));
      await tester.pumpAndSettle();

      await tester.tap(find.text('Acceso completo').last);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Guardar permisos'));
      await tester.pumpAndSettle();

      final putAlcances = adapter.peticiones.lastWhere(
        (p) => p.method == 'PUT' && p.path == '/tokens-personales/2/alcances',
      );
      expect((putAlcances.data as Map<String, dynamic>)['alcances'], isNull);

      // 3) Revocar un token con confirmación
      await tester.ensureVisible(find.text('Revocar').first);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Revocar').first);
      await tester.pumpAndSettle();
      await tester.tap(
        find.descendant(
          of: find.byType(AlertDialog),
          matching: find.text('Revocar'),
        ),
      );
      await tester.pumpAndSettle();

      expect(
        adapter.peticiones.any(
          (p) => p.method == 'DELETE' && p.path == '/tokens-personales/1',
        ),
        isTrue,
      );
      expect(find.text('Claude'), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );
}
