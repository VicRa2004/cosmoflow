import 'package:cosmoflow_mobile/core/api/api_client.dart';
import 'package:cosmoflow_mobile/core/auth/almacenamiento_seguro.dart';
import 'package:cosmoflow_mobile/core/auth/sesion_store.dart';
import 'package:cosmoflow_mobile/core/auth/usuario_sesion.dart';
import 'package:cosmoflow_mobile/core/theme/tema_app.dart';
import 'package:cosmoflow_mobile/core/tiempo_real/eventos_en_vivo.dart';
import 'package:cosmoflow_mobile/core/tiempo_real/turnos.dart';
import 'package:cosmoflow_mobile/modules/tareas/api/tareas_api.dart';
import 'package:cosmoflow_mobile/modules/tareas/pages/tareas_page.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

/// Cada petición queda retenida: la prueba decide en qué orden responden.
typedef _Peticion = (RequestOptions, RequestInterceptorHandler);

Map<String, dynamic> _pagina(String titulo) => <String, dynamic>{
  'datos': [
    {'id': 1, 'titulo': titulo, 'estado': 'pendiente', 'prioridad': 'media'},
  ],
  'pagina': 1,
  'totalPaginas': 1,
  'totalElementos': 1,
};

void main() {
  test('Turnos: nada viejo se acepta tras algo más nuevo', () {
    final turnos = Turnos();
    final vieja = turnos.pedir(silenciosa: true);
    final nueva = turnos.pedir(silenciosa: true);
    expect(turnos.aceptar(nueva), isTrue);
    expect(turnos.aceptar(vieja), isFalse);
    expect(turnos.aceptar(nueva), isTrue);

    // Mientras la silenciosa no llegue, la anterior sirve.
    final visible = turnos.pedir();
    final silenciosa = turnos.pedir(silenciosa: true);
    expect(turnos.aceptar(visible), isTrue);
    expect(turnos.aceptar(silenciosa), isTrue);

    // Una visible descarta lo anterior ya al pedirse.
    final antes = turnos.pedir(silenciosa: true);
    turnos.pedir();
    expect(turnos.aceptar(antes), isFalse);

    final enVuelo = turnos.pedir(silenciosa: true);
    turnos.descartar();
    expect(turnos.aceptar(enVuelo), isFalse);
  });

  group('TareasPage', () {
    late List<_Peticion> peticiones;

    /// Sin `pumpAndSettle`: el indicador de carga no para mientras haya espera.
    Future<void> asentar(WidgetTester t) async {
      for (var i = 0; i < 5; i++) {
        await t.pump(const Duration(milliseconds: 100));
      }
    }

    Future<void> montar(WidgetTester t) async {
      peticiones = <_Peticion>[];
      final dio = Dio(BaseOptions(baseUrl: 'http://api'))
        ..interceptors.add(
          InterceptorsWrapper(onRequest: (o, h) => peticiones.add((o, h))),
        );
      final sesion =
          SesionStore(almacenamientoSeguro: MemoriaAlmacenamientoSeguro())
            ..establecerSesion(
              accessToken: 'jwt',
              usuario: const UsuarioSesion(
                id: 1,
                nombre: 'Ana',
                email: 'ana@cosmoflow.com',
                emailVerificado: true,
              ),
            );
      await t.pumpWidget(
        MaterialApp(
          theme: TemaApp.claro,
          home: TareasPage(
            sesionStore: sesion,
            tareasApi: TareasApi(
              apiClient: ApiClient(sesionStore: sesion, dio: dio),
            ),
          ),
        ),
      );
      await t.pump(const Duration(milliseconds: 1));
    }

    Future<void> responder(WidgetTester t, int i, String titulo) async {
      final (o, h) = peticiones[i];
      h.resolve(Response(requestOptions: o, data: _pagina(titulo)));
      await asentar(t);
    }

    Future<void> fallar(WidgetTester t, int i) async {
      final (o, h) = peticiones[i];
      h.reject(DioException(requestOptions: o));
      await asentar(t);
    }

    Future<void> enVivo(WidgetTester t) async {
      EventosEnVivo.cambios[RecursoEnVivo.tareas]!.value++;
      await t.pump(const Duration(milliseconds: 1));
    }

    testWidgets('dos recargas en vivo en desorden dejan la nueva', (t) async {
      await montar(t);
      await responder(t, 0, 'Inicial');
      await enVivo(t);
      await enVivo(t);
      await responder(t, 2, 'Nueva');
      await responder(t, 1, 'Vieja');
      expect(find.text('Nueva'), findsOneWidget);
      expect(find.text('Vieja'), findsNothing);
    });

    testWidgets('una recarga en vivo no pisa una carga manual posterior', (
      t,
    ) async {
      await montar(t);
      await responder(t, 0, 'Inicial');
      await enVivo(t);
      await t.tap(find.text('Fijadas'));
      await t.pump(const Duration(milliseconds: 1));
      await responder(t, 2, 'Filtrada');
      await responder(t, 1, 'Vieja');
      expect(find.text('Filtrada'), findsOneWidget);
      expect(find.text('Vieja'), findsNothing);
    });

    testWidgets('un error viejo no tapa un resultado nuevo', (t) async {
      await montar(t);
      await enVivo(t);
      await responder(t, 1, 'Nueva');
      await fallar(t, 0);
      expect(find.text('Nueva'), findsOneWidget);
      expect(find.text('No se pudieron cargar las tareas.'), findsNothing);
    });

    testWidgets('si la recarga en vivo falla, vale la carga anterior', (
      t,
    ) async {
      await montar(t);
      await enVivo(t);
      await fallar(t, 1);
      await responder(t, 0, 'Inicial');
      expect(find.text('Inicial'), findsOneWidget);
    });

    testWidgets('la recarga en vivo usa la búsqueda enviada', (t) async {
      await montar(t);
      await responder(t, 0, 'Inicial');
      await t.enterText(find.byType(TextField), 'informe');
      await t.testTextInput.receiveAction(TextInputAction.search);
      await t.pump(const Duration(milliseconds: 1));
      await responder(t, 1, 'Informe');
      await t.enterText(find.byType(TextField), 'a medias');
      await enVivo(t);
      expect(peticiones[2].$1.queryParameters.values, contains('informe'));
      expect(
        peticiones[2].$1.queryParameters.values,
        isNot(contains('a medias')),
      );
      await responder(t, 2, 'Informe 2');
      expect(find.text('a medias'), findsOneWidget);
    });
  });
}
