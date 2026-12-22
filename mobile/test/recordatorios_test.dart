import 'dart:convert';
import 'dart:typed_data';

import 'package:cosmoflow_mobile/core/api/api_client.dart';
import 'package:cosmoflow_mobile/core/auth/almacenamiento_seguro.dart';
import 'package:cosmoflow_mobile/core/auth/sesion_store.dart';
import 'package:cosmoflow_mobile/core/auth/usuario_sesion.dart';
import 'package:cosmoflow_mobile/core/theme/tema_app.dart';
import 'package:cosmoflow_mobile/modules/organizaciones/api/organizaciones_api.dart';
import 'package:cosmoflow_mobile/modules/recordatorios/api/recordatorios_api.dart';
import 'package:cosmoflow_mobile/modules/recordatorios/models/recordatorio_model.dart';
import 'package:cosmoflow_mobile/modules/recordatorios/pages/recordatorio_editor_page.dart';
import 'package:cosmoflow_mobile/modules/recordatorios/pages/recordatorios_page.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

class _AdaptadorMock implements HttpClientAdapter {
  _AdaptadorMock(this.handler);

  final Object? Function(RequestOptions options) handler;
  final List<RequestOptions> peticiones = <RequestOptions>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    peticiones.add(options);
    final body = handler(options);
    return ResponseBody.fromString(
      body == null ? '' : jsonEncode(body),
      200,
      headers: <String, List<String>>{
        Headers.contentTypeHeader: <String>[Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

Map<String, dynamic> _json({String estado = 'activo'}) => <String, dynamic>{
  'id': 7,
  'titulo': 'Pagar internet',
  'descripcion': 'Cargo automático',
  'organizacionId': null,
  'organizacionNombre': null,
  'estado': estado,
  'paraTodos': false,
  'destinatarioIds': <int>[],
  'destinatarios': <Object>[],
  'zonaHoraria': 'America/Mexico_City',
  'fechaInicio': '2026-12-15',
  'horaLocal': '09:00',
  'tipoRepeticion': 'mensual',
  'intervalo': 1,
  'diasSemana': <int>[],
  'fechaFin': null,
  'maxRepeticiones': 12,
  'proximaOcurrencia': null,
  'puedeEditar': true,
};

void main() {
  test('formatearRepeticion describe la repetición como la web', () {
    final r = RecordatorioDto.fromJson(_json());
    expect(formatearRepeticion(r), 'Cada mes · día 15 · 12 veces');
    expect(
      formatearRepeticion(
        RecordatorioDto.fromJson(<String, dynamic>{
          ..._json(),
          'tipoRepeticion': 'semanal',
          'intervalo': 2,
          'diasSemana': <int>[5, 1],
          'maxRepeticiones': null,
          'fechaFin': '2027-01-01',
        }),
      ),
      'Cada 2 semanas · Lun, Vie · hasta 2027-01-01',
    );
  });

  test('RecordatorioFormValores valida reglas cruzadas y arma el body', () {
    const base = RecordatorioFormValores(
      titulo: ' Pagar ',
      fechaInicio: '2026-12-15',
      horaLocal: '09:00',
    );
    expect(base.validar(), isNull);
    final personal = base.aPayload(editando: false);
    expect(personal['titulo'], 'Pagar');
    expect(personal['organizacionId'], isNull);
    expect(personal['paraTodos'], isFalse);
    expect(personal['maxRepeticiones'], isNull);

    const sinDestinatarios = RecordatorioFormValores(
      titulo: 'x',
      fechaInicio: '2026-12-15',
      horaLocal: '09:00',
      organizacionId: 3,
      paraTodos: false,
    );
    expect(sinDestinatarios.validar(), contains('destinatario'));

    const finAntes = RecordatorioFormValores(
      titulo: 'x',
      fechaInicio: '2026-12-15',
      horaLocal: '09:00',
      tipoRepeticion: TipoRepeticion.diaria,
      modoFin: ModoFin.fecha,
      fechaFin: '2026-12-01',
    );
    expect(finAntes.validar(), contains('anterior'));

    const semanal = RecordatorioFormValores(
      titulo: 'x',
      fechaInicio: '2026-12-15',
      horaLocal: '09:00',
      organizacionId: 3,
      destinatarioIds: <int>[4],
      paraTodos: false,
      tipoRepeticion: TipoRepeticion.semanal,
      intervalo: 2,
      diasSemana: <int>[1, 3],
      modoFin: ModoFin.repeticiones,
      maxRepeticiones: 4,
    );
    final editado = semanal.aPayload(editando: true);
    expect(editado.containsKey('organizacionId'), isFalse);
    expect(editado['destinatarioIds'], <int>[4]);
    expect(editado['diasSemana'], <int>[1, 3]);
    expect(editado['intervalo'], 2);
    expect(editado['maxRepeticiones'], 4);
    expect(editado['fechaFin'], isNull);
  });

  testWidgets('RecordatoriosPage lista, pausa y envía a la papelera', (
    tester,
  ) async {
    var estado = 'activo';
    final adaptador = _AdaptadorMock((o) {
      if (o.method == 'GET') {
        return <String, dynamic>{
          'datos': <Object>[_json(estado: estado)],
          'totalPaginas': 1,
        };
      }
      if (o.path.endsWith('/pausar')) estado = 'pausado';
      return o.method == 'DELETE' ? null : _json(estado: estado);
    });
    final store = SesionStore(
      almacenamientoSeguro: MemoriaAlmacenamientoSeguro(),
    );
    store.establecerSesion(
      accessToken: 'jwt',
      usuario: const UsuarioSesion(
        id: 1,
        nombre: 'Ana',
        email: 'ana@test.com',
        emailVerificado: true,
      ),
    );
    store.establecerPermisos(<String>{
      'recordatorios:leer',
      'recordatorios:crear',
      'recordatorios:actualizar',
      'recordatorios:eliminar',
    });
    final apiClient = ApiClient(sesionStore: store);
    apiClient.dio.httpClientAdapter = adaptador;

    await tester.pumpWidget(
      MaterialApp(
        theme: TemaApp.claro,
        home: RecordatoriosPage(
          sesionStore: store,
          recordatoriosApi: RecordatoriosApi(apiClient: apiClient),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Pagar internet'), findsOneWidget);
    expect(find.text('Cada mes · día 15 · 12 veces'), findsOneWidget);
    expect(find.text('Personal'), findsOneWidget);
    expect(find.text('Nuevo recordatorio'), findsOneWidget);

    await tester.tap(find.byTooltip('Opciones'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Pausar'));
    await tester.pumpAndSettle();
    expect(
      adaptador.peticiones.any((p) => p.path.endsWith('/7/pausar')),
      isTrue,
    );
    expect(find.text('Pausado'), findsOneWidget);

    await tester.tap(find.byTooltip('Opciones'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Eliminar'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Enviar a la papelera'));
    await tester.pumpAndSettle();
    expect(
      adaptador.peticiones.any(
        (p) => p.method == 'DELETE' && p.path.endsWith('/recordatorios/7'),
      ),
      isTrue,
    );
  });

  testWidgets(
    'RecordatorioEditorPage crea uno personal con el body de la API',
    (tester) async {
      final adaptador = _AdaptadorMock((o) {
        if (o.path.endsWith('/organizaciones')) {
          return <String, dynamic>{
            'datos': <Object>[],
            'pagina': 1,
            'totalPaginas': 1,
            'totalElementos': 0,
          };
        }
        return _json();
      });
      final store = SesionStore(
        almacenamientoSeguro: MemoriaAlmacenamientoSeguro(),
      );
      store.establecerSesion(
        accessToken: 'jwt',
        usuario: const UsuarioSesion(
          id: 1,
          nombre: 'Ana',
          email: 'ana@test.com',
          emailVerificado: true,
        ),
      );
      final apiClient = ApiClient(sesionStore: store);
      apiClient.dio.httpClientAdapter = adaptador;
      bool? resultado;

      await tester.pumpWidget(
        MaterialApp(
          theme: TemaApp.claro,
          home: Builder(
            builder: (context) => TextButton(
              onPressed: () async {
                resultado = await Navigator.of(context).push<bool>(
                  MaterialPageRoute<bool>(
                    builder: (_) => RecordatorioEditorPage(
                      recordatoriosApi: RecordatoriosApi(apiClient: apiClient),
                      organizacionesApi: OrganizacionesApi(
                        apiClient: apiClient,
                      ),
                    ),
                  ),
                );
              },
              child: const Text('abrir'),
            ),
          ),
        ),
      );
      await tester.tap(find.text('abrir'));
      await tester.pumpAndSettle();

      await tester.enterText(
        find.widgetWithText(TextFormField, 'Título'),
        'Renovar dominio',
      );
      await tester.tap(find.text('Guardar'));
      await tester.pumpAndSettle();

      final post = adaptador.peticiones.singleWhere((p) => p.method == 'POST');
      expect(post.path, endsWith('/recordatorios'));
      final body = post.data as Map<String, dynamic>;
      expect(body['titulo'], 'Renovar dominio');
      expect(body['organizacionId'], isNull);
      expect(body['horaLocal'], '09:00');
      expect(body['tipoRepeticion'], 'una_vez');
      expect(body.containsKey('zonaHoraria'), isFalse);
      expect(resultado, isTrue);
    },
  );

  testWidgets('RecordatorioEditorPage muestra sin formulario uno ajeno', (
    tester,
  ) async {
    final apiClient = ApiClient(
      sesionStore: SesionStore(
        almacenamientoSeguro: MemoriaAlmacenamientoSeguro(),
      ),
    );
    apiClient.dio.httpClientAdapter = _AdaptadorMock(
      (_) => <String, dynamic>{..._json(), 'puedeEditar': false},
    );
    await tester.pumpWidget(
      MaterialApp(
        theme: TemaApp.claro,
        home: RecordatorioEditorPage(
          recordatoriosApi: RecordatoriosApi(apiClient: apiClient),
          organizacionesApi: OrganizacionesApi(apiClient: apiClient),
          id: 7,
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Pagar internet'), findsOneWidget);
    expect(find.byType(TextFormField), findsNothing);
    expect(find.text('Guardar'), findsNothing);
  });
}
