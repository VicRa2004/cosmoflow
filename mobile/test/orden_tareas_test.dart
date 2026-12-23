import 'dart:convert';
import 'dart:typed_data';

import 'package:cosmoflow_mobile/core/api/api_client.dart';
import 'package:cosmoflow_mobile/core/auth/almacenamiento_seguro.dart';
import 'package:cosmoflow_mobile/core/auth/sesion_store.dart';
import 'package:cosmoflow_mobile/core/auth/usuario_sesion.dart';
import 'package:cosmoflow_mobile/core/theme/tema_app.dart';
import 'package:cosmoflow_mobile/modules/tareas/api/tareas_api.dart';
import 'package:cosmoflow_mobile/modules/tareas/models/tarea_model.dart';
import 'package:cosmoflow_mobile/modules/tareas/pages/tareas_page.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

class _FakeOrdenAdapter implements HttpClientAdapter {
  final List<Map<String, dynamic>> queries = <Map<String, dynamic>>[];

  final List<Map<String, dynamic>> _tareas = <Map<String, dynamic>>[
    <String, dynamic>{
      'id': 13,
      'titulo': 'Cierre de octubre (antigua)',
      'contenido': '',
      'estado': 'completada',
      'prioridad': 'baja',
      'fechaVencimiento': '2026-10-15',
      'organizacionId': 2,
      'equipoId': 1,
      'responsableIds': <int>[1],
      'revisorIds': <int>[],
    },
    <String, dynamic>{
      'id': 16,
      'titulo': 'Ajuste reciente de hoy',
      'contenido': '',
      'estado': 'completada',
      'prioridad': 'alta',
      'fechaVencimiento': '2026-12-28',
      'organizacionId': 2,
      'equipoId': 1,
      'responsableIds': <int>[1],
      'revisorIds': <int>[],
    },
  ];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    if (options.method == 'GET' && options.path == '/tareas') {
      final q = Map<String, dynamic>.from(options.queryParameters);
      queries.add(q);

      var datos = _tareas.where((t) {
        if (q['estado'] != null && t['estado'] != q['estado']) return false;
        if (q['asignadas'] == true) {
          final resp = (t['responsableIds'] as List<dynamic>).cast<int>();
          if (!resp.contains(1)) return false;
        }
        return true;
      }).toList();

      if (q['orden'] == 'recientes') {
        datos = datos.reversed.toList();
      } else if (q['orden'] == 'vencimiento_desc') {
        datos = datos.reversed.toList();
      }

      return ResponseBody.fromString(
        jsonEncode(<String, dynamic>{
          'datos': datos,
          'pagina': 1,
          'totalPaginas': 1,
          'totalElementos': datos.length,
        }),
        200,
        headers: <String, List<String>>{
          Headers.contentTypeHeader: <String>['application/json'],
        },
      );
    }

    return ResponseBody.fromString('{"error":"No encontrado"}', 404);
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  test('TareasApi.obtenerTodos envía el parámetro orden cuando se especifica', () async {
    final adapter = _FakeOrdenAdapter();
    final sesion = SesionStore(
      almacenamientoSeguro: MemoriaAlmacenamientoSeguro(),
    );
    sesion.establecerSesion(
      accessToken: 'token',
      usuario: const UsuarioSesion(
        id: 1,
        email: 'admin@dev.com',
        nombre: 'Admin',
        emailVerificado: true,
      ),
    );
    final dio = Dio(BaseOptions(baseUrl: 'http://localhost:3000/api'))
      ..httpClientAdapter = adapter;
    final api = TareasApi(apiClient: ApiClient(sesionStore: sesion, dio: dio));

    await api.obtenerTodos(asignadas: true, estado: EstadoTarea.completada);
    await api.obtenerTodos(
      asignadas: true,
      estado: EstadoTarea.completada,
      orden: OrdenTareas.recientes,
    );
    await api.obtenerTodos(
      asignadas: true,
      estado: EstadoTarea.completada,
      orden: OrdenTareas.antiguas,
    );

    expect(adapter.queries[0].containsKey('orden'), isFalse);
    expect(adapter.queries[1]['orden'], 'recientes');
    expect(adapter.queries[2]['orden'], 'antiguas');
  });

  testWidgets('TareasPage permite cambiar el orden en Asignadas a mí + Completada', (
    tester,
  ) async {
    final adapter = _FakeOrdenAdapter();
    final sesion = SesionStore(
      almacenamientoSeguro: MemoriaAlmacenamientoSeguro(),
    );
    sesion.establecerSesion(
      accessToken: 'token',
      usuario: const UsuarioSesion(
        id: 1,
        email: 'admin@dev.com',
        nombre: 'Admin',
        emailVerificado: true,
      ),
    );
    sesion.establecerPermisos(const <String>{'tareas:leer'});

    final dio = Dio(BaseOptions(baseUrl: 'http://localhost:3000/api'))
      ..httpClientAdapter = adapter;
    final api = TareasApi(apiClient: ApiClient(sesionStore: sesion, dio: dio));

    await tester.pumpWidget(
      MaterialApp(
        theme: TemaApp.claro,
        home: TareasPage(sesionStore: sesion, tareasApi: api),
      ),
    );
    await tester.pumpAndSettle();

    // Activar "Asignadas a mí"
    await tester.ensureVisible(find.text('Asignadas a mí'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Asignadas a mí'));
    await tester.pumpAndSettle();

    // Cambiar estado a "Completada"
    await tester.ensureVisible(find.text('Pendiente'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Pendiente'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Completada').last);
    await tester.pumpAndSettle();

    expect(find.text('Cierre de octubre (antigua)'), findsOneWidget);
    expect(find.text('Ajuste reciente de hoy'), findsOneWidget);

    // Cambiar orden a "Más recientes"
    await tester.ensureVisible(find.text('Vencimiento más próximo'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Vencimiento más próximo'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Más recientes').last);
    await tester.pumpAndSettle();

    expect(adapter.queries.last['orden'], 'recientes');
    expect(adapter.queries.last['estado'], 'completada');
    expect(adapter.queries.last['asignadas'], isTrue);

    // Estado y orden son de la lista: el tablero los ignora y al volver siguen puestos.
    await tester.tap(find.byTooltip('Vista de tablero'));
    await tester.pumpAndSettle();
    expect(find.text('Más recientes'), findsNothing);
    expect(adapter.queries.last.containsKey('orden'), isFalse);
    expect(adapter.queries.last.containsKey('estado'), isFalse);
    await tester.tap(find.byTooltip('Vista de lista'));
    await tester.pumpAndSettle();
    expect(adapter.queries.last['orden'], 'recientes');
    expect(tester.takeException(), isNull);
  });
}
