import 'dart:convert';
import 'dart:typed_data';

import 'package:cosmoflow_mobile/core/api/api_client.dart';
import 'package:cosmoflow_mobile/core/auth/almacenamiento_seguro.dart';
import 'package:cosmoflow_mobile/core/auth/sesion_store.dart';
import 'package:cosmoflow_mobile/core/auth/usuario_sesion.dart';
import 'package:cosmoflow_mobile/core/theme/tema_app.dart';
import 'package:cosmoflow_mobile/modules/dashboard/models/filtros_pendientes.dart';
import 'package:cosmoflow_mobile/modules/dashboard/pages/dashboard_page.dart';
import 'package:cosmoflow_mobile/modules/organizaciones/api/organizaciones_api.dart';
import 'package:cosmoflow_mobile/modules/tareas/api/tareas_api.dart';
import 'package:cosmoflow_mobile/modules/tareas/models/tarea_model.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

class _FakeFiltrosPendientesAdapter implements HttpClientAdapter {
  final List<Map<String, dynamic>> tareas = <Map<String, dynamic>>[
    <String, dynamic>{
      'id': 1,
      'titulo': 'Pagar luz',
      'contenido': '',
      'estado': 'pendiente',
      'prioridad': 'alta',
      'fechaVencimiento': '2026-11-17',
      'tagIds': <int>[10],
      'responsableIds': <int>[],
      'revisorIds': <int>[],
    },
    <String, dynamic>{
      'id': 2,
      'titulo': 'Revisar diseño',
      'contenido': '',
      'estado': 'en_progreso',
      'prioridad': 'media',
      'organizacionId': 1,
      'equipoId': 5,
      'responsableIds': <int>[7],
      'revisorIds': <int>[99],
    },
  ];

  final List<Map<String, dynamic>> consultasPendientes = <Map<String, dynamic>>[];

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
    if (options.method == 'GET' && options.path == '/tareas/pendientes') {
      final q = Map<String, dynamic>.from(options.queryParameters);
      consultasPendientes.add(q);

      final filtradas = tareas.where((t) {
        if (q['tipo'] == 'personal' && t['organizacionId'] != null) {
          return false;
        }
        if (q['tipo'] == 'equipo' && t['equipoId'] == null) return false;
        if (q['equipoId'] != null && t['equipoId'] != q['equipoId']) {
          return false;
        }
        if (q['prioridad'] != null && t['prioridad'] != q['prioridad']) {
          return false;
        }
        if (q['estado'] != null && t['estado'] != q['estado']) return false;
        if (q['tagId'] != null) {
          final tags = (t['tagIds'] as List<dynamic>).cast<int>();
          if (!tags.contains(q['tagId'])) return false;
        }
        if (q['sinFecha'] == true && t['fechaVencimiento'] != null) {
          return false;
        }
        return true;
      }).toList(growable: false);

      return _okJson(<String, dynamic>{
        'datos': filtradas,
        'pagina': 1,
        'totalPaginas': 1,
        'totalElementos': filtradas.length,
      });
    }

    if (options.method == 'GET' && options.path == '/tareas') {
      return _okJson(<String, dynamic>{
        'datos': const <Map<String, dynamic>>[],
        'pagina': 1,
        'totalPaginas': 1,
        'totalElementos': 0,
      });
    }

    if (options.method == 'GET' && options.path == '/tags') {
      return _okJson(<String, dynamic>{
        'datos': <Map<String, dynamic>>[
          <String, dynamic>{'id': 10, 'nombre': 'Urgente', 'color': '#ef4444'},
        ],
        'pagina': 1,
        'totalPaginas': 1,
        'totalElementos': 1,
      });
    }

    if (options.method == 'GET' && options.path == '/organizaciones') {
      return _okJson(<String, dynamic>{
        'datos': <Map<String, dynamic>>[
          <String, dynamic>{
            'id': 1,
            'nombre': 'Acme',
            'descripcion': '',
            'color': '#6366f1',
          },
        ],
        'pagina': 1,
        'totalPaginas': 1,
        'totalElementos': 1,
      });
    }

    if (options.method == 'GET' && options.path == '/organizaciones/1/equipos') {
      return _okJson(<Map<String, dynamic>>[
        <String, dynamic>{
          'id': 5,
          'organizacionId': 1,
          'nombre': 'Producto',
          'descripcion': '',
          'color': '#10b981',
          'miembros': <Map<String, dynamic>>[
            <String, dynamic>{'usuarioId': 7, 'puedeCrearTareas': true},
          ],
        },
      ]);
    }

    if (options.method == 'GET' && options.path == '/organizaciones/1/proyectos') {
      return _okJson(const <Map<String, dynamic>>[]);
    }

    if (options.method == 'GET' && options.path == '/organizaciones/1/tags') {
      return _okJson(<String, dynamic>{
        'datos': const <Map<String, dynamic>>[],
        'pagina': 1,
        'totalPaginas': 1,
        'totalElementos': 0,
      });
    }

    if (options.method == 'GET' && options.path == '/organizaciones/1/miembros') {
      return _okJson(<Map<String, dynamic>>[
        <String, dynamic>{
          'usuarioId': 7,
          'nombre': 'Ana',
          'email': 'ana@dev.com',
          'rol': 'miembro',
        },
      ]);
    }

    return ResponseBody.fromString('{"error":"No encontrado"}', 404);
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  test('FiltrosPendientes traduce presets de vencimiento, destinos y conteo', () {
    final hoy = DateTime(2026, 11, 18, 10, 30);
    const vacio = FiltrosPendientes();
    expect(vacio.hayFiltrosActivos, isFalse);
    expect(vacio.cantidadActivos, 0);

    final vencidas = vacio.conVencimiento(PresetVencimientoPendientes.vencidas);
    expect(vencidas.venceDesdeApi(hoy), isNull);
    expect(vencidas.venceHastaApi(hoy), '2026-11-17');

    final deHoy = vacio.conVencimiento(PresetVencimientoPendientes.hoy);
    expect(deHoy.venceDesdeApi(hoy), '2026-11-18');
    expect(deHoy.venceHastaApi(hoy), '2026-11-18');

    final semana = vacio.conVencimiento(PresetVencimientoPendientes.semana);
    expect(semana.venceDesdeApi(hoy), '2026-11-16');
    expect(semana.venceHastaApi(hoy), '2026-11-22');

    final sinFecha = vacio.conVencimiento(PresetVencimientoPendientes.sinFecha);
    expect(sinFecha.sinFechaApi, isTrue);

    final combinado = vacio
        .conTipo(TipoDestinoPendientes.equipo)
        .conDestino('e:2:9')
        .conPrioridad(PrioridadTarea.alta)
        .conEstado(EstadoTarea.enProgreso)
        .conTag(14);
    expect(combinado.organizacionSeleccionadaId, 2);
    expect(combinado.equipoIdApi, 9);
    expect(combinado.proyectoIdApi, isNull);
    expect(combinado.cantidadActivos, 5);

    // Cambiar a personal limpia destino y tag.
    final personal = combinado.conTipo(TipoDestinoPendientes.personal);
    expect(personal.destino, isNull);
    expect(personal.tagId, isNull);
  });

  testWidgets(
    'DashboardPage permite combinar filtros, muestra estado vacío y limpia todos los filtros',
    (tester) async {
      final adapter = _FakeFiltrosPendientesAdapter();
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
      sesion.establecerPermisos(const <String>{'tareas:leer'});

      final dio = Dio(BaseOptions(baseUrl: 'http://localhost:3000/api'))
        ..httpClientAdapter = adapter;
      final apiClient = ApiClient(sesionStore: sesion, dio: dio);
      final tareasApi = TareasApi(apiClient: apiClient);
      final orgApi = OrganizacionesApi(apiClient: apiClient);

      await tester.pumpWidget(
        MaterialApp(
          theme: TemaApp.claro,
          home: DashboardPage(
            sesionStore: sesion,
            tareasApi: tareasApi,
            organizacionesApi: orgApi,
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Hola, Ana · 2 pendientes'), findsOneWidget);
      expect(find.text('Pagar luz'), findsOneWidget);
      expect(find.text('Revisar diseño'), findsOneWidget);

      // Filtrar por Prioridad: Alta -> 1 pendiente
      await tester.ensureVisible(find.text('Todas las prioridades'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Todas las prioridades'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Alta').last);
      await tester.pumpAndSettle();

      expect(find.text('Hola, Ana · 1 pendiente'), findsOneWidget);
      expect(find.text('Pagar luz'), findsOneWidget);
      expect(find.text('Revisar diseño'), findsNothing);
      expect(find.text('Limpiar (1)'), findsOneWidget);

      // Combinar con Estado: En progreso (dentro de «Más filtros») -> 0 pendientes y estado vacío de filtros
      await tester.ensureVisible(find.text('Más filtros'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Más filtros'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Todos los estados'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('En progreso').last);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Listo'));
      await tester.pumpAndSettle();

      expect(find.text('Más filtros (1)'), findsOneWidget);
      expect(find.text('Limpiar (2)'), findsOneWidget);
      expect(find.text('Hola, Ana · Todo al día'), findsOneWidget);
      expect(find.text('No hay pendientes con estos filtros'), findsOneWidget);
      expect(find.text('Limpiar filtros'), findsOneWidget);

      // Limpiar todos los filtros -> vuelve a 2 pendientes
      await tester.tap(find.text('Limpiar filtros'));
      await tester.pumpAndSettle();

      expect(find.text('Hola, Ana · 2 pendientes'), findsOneWidget);
      expect(find.text('Pagar luz'), findsOneWidget);
      expect(find.text('Revisar diseño'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );
}
