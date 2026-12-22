import 'package:cosmoflow_mobile/core/api/api_client.dart';
import 'package:cosmoflow_mobile/core/api/auth_interceptor.dart';
import 'package:cosmoflow_mobile/core/auth/almacenamiento_seguro.dart';
import 'package:cosmoflow_mobile/core/auth/sesion_store.dart';
import 'package:cosmoflow_mobile/core/auth/usuario_sesion.dart';
import 'package:cosmoflow_mobile/core/theme/tema_app.dart';
import 'package:cosmoflow_mobile/main.dart';
import 'package:cosmoflow_mobile/modules/auth/api/auth_api.dart';
import 'package:cosmoflow_mobile/modules/auth/widgets/google_oauth_sheet.dart';
import 'package:cosmoflow_mobile/modules/notas/models/nota_model.dart';
import 'package:cosmoflow_mobile/modules/tags/models/tag_model.dart';
import 'package:cosmoflow_mobile/modules/tareas/models/tarea_model.dart';
import 'package:cosmoflow_mobile/modules/tareas/widgets/tarea_fila.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('AuthInterceptor extrae el refreshToken del cuerpo de la respuesta', () {
    final conToken = <String, dynamic>{
      'accessToken': 'jwt',
      'refreshToken': 'rt',
    };
    final sinToken = <String, dynamic>{'accessToken': 'jwt'};

    expect(AuthInterceptor.extraerRefreshToken(conToken), equals('rt'));
    expect(AuthInterceptor.extraerRefreshToken(sinToken), isNull);
    expect(AuthInterceptor.extraerRefreshToken('texto'), isNull);
  });

  test('AuthInterceptor y ResultadoCallbackGoogle extraen cookies y callbacks OAuth', () {
    const headers = <String>[
      'google_oauth=estado123.verifier456; Path=/api/auth/google; HttpOnly; SameSite=Lax',
    ];
    expect(
      AuthInterceptor.extraerValorCookie(headers, 'google_oauth'),
      equals('estado123.verifier456'),
    );

    final exito = ResultadoCallbackGoogle.intentarExtraer(
      'https://cosmoflow.saasil.mx/api/auth/google/callback?code=4/0AeanS&state=abc123',
    );
    expect(exito, isNotNull);
    expect(exito!.esValido, isTrue);
    expect(exito.code, equals('4/0AeanS'));
    expect(exito.state, equals('abc123'));

    final fallo = ResultadoCallbackGoogle.intentarExtraer(
      'https://cosmoflow.saasil.mx/login?error=google',
    );
    expect(fallo, isNotNull);
    expect(fallo!.esValido, isFalse);
  });

  test('Modelos TareaDto, NotaDto y TagDto parsean respuestas del backend', () {
    final tarea = TareaDto.fromJson(<String, dynamic>{
      'id': 42,
      'titulo': 'Preparar release móvil',
      'contenido': 'Revisar pruebas de integración',
      'estado': 'en_progreso',
      'prioridad': 'alta',
      'fechaInicio': '2026-11-06',
      'fechaVencimiento': '2026-11-10',
      'color': '#4F46E5',
      'tagIds': <int>[1, 2],
      'responsableIds': <int>[5],
    });
    expect(tarea.id, equals(42));
    expect(tarea.estado, equals(EstadoTarea.enProgreso));
    expect(tarea.prioridad, equals(PrioridadTarea.alta));

    final nota = NotaDto.fromJson(<String, dynamic>{
      'id': 7,
      'titulo': 'Arquitectura Flutter',
      'contenido': '# Notas de diseño',
      'color': '#059669',
      'tagIds': <int>[3],
    });
    expect(nota.id, equals(7));
    expect(nota.tagIds, equals(<int>[3]));

    final tag = TagDto.fromJson(<String, dynamic>{
      'id': 3,
      'nombre': 'Mobile',
      'color': '#4F46E5',
    });
    expect(tag.nombre, equals('Mobile'));
  });

  testWidgets('TareaFila marca la tarea como completada al deslizar', (
    WidgetTester tester,
  ) async {
    var alternado = false;
    const tareaAbierta = TareaDto(
      id: 1,
      titulo: 'Revisar PR',
      contenido: '',
      estado: EstadoTarea.pendiente,
      prioridad: PrioridadTarea.media,
    );

    await tester.pumpWidget(
      MaterialApp(
        theme: TemaApp.claro,
        home: Scaffold(
          body: TareaFila(
            tarea: tareaAbierta,
            onTap: () {},
            onAlternarCompletada: () => alternado = true,
          ),
        ),
      ),
    );

    expect(find.byType(Dismissible), findsOneWidget);
    await tester.drag(find.byType(TareaFila), const Offset(450, 0));
    await tester.pumpAndSettle();
    expect(alternado, isTrue);
  });

  testWidgets(
    'Navega por todas las secciones del MainShell (Pendientes, Notas, Perfil y Tags desde Perfil)',
    (WidgetTester tester) async {
      final almacenamiento = MemoriaAlmacenamientoSeguro();
      final sesionStore = SesionStore(almacenamientoSeguro: almacenamiento);
      final apiClient = ApiClient(sesionStore: sesionStore);
      final authApi = AuthApi(apiClient: apiClient);

      await tester.pumpWidget(
        CosmoflowMobileApp(
          sesionStore: sesionStore,
          authApi: authApi,
          restaurarAlIniciar: false,
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Iniciar sesión'), findsOneWidget);
      expect(find.text('Continuar con Google'), findsOneWidget);

      sesionStore.establecerSesion(
        accessToken: 'jwt-test',
        usuario: const UsuarioSesion(
          id: 1,
          nombre: 'Ana',
          email: 'ana@cosmoflow.com',
          emailVerificado: true,
          roles: <String>['ADMIN'],
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Nada pendiente'), findsOneWidget);

      await tester.tap(find.text('Notas'));
      await tester.pumpAndSettle();
      expect(find.text('Sin notas'), findsOneWidget);

      await tester.tap(find.text('Orgs'));
      await tester.pumpAndSettle();
      expect(find.text('Sin organizaciones'), findsOneWidget);

      await tester.tap(find.text('Perfil'));
      await tester.pumpAndSettle();
      expect(find.text('Email verificado'), findsOneWidget);

      await tester.ensureVisible(find.text('Tags'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Tags'));
      await tester.pumpAndSettle();
      expect(find.text('Sin etiquetas'), findsOneWidget);
      await tester.pageBack();
      await tester.pumpAndSettle();

      await tester.scrollUntilVisible(
        find.text('Oscuro'),
        -200,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.tap(find.text('Oscuro'));
      await tester.pumpAndSettle();
      expect(sesionStore.modoTema, equals(ThemeMode.dark));

      await tester.scrollUntilVisible(
        find.text('Seguridad de la cuenta'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.text('Seguridad de la cuenta'), findsOneWidget);
    },
  );

  testWidgets('Mientras restaura la sesión muestra la carga, no el login', (
    WidgetTester tester,
  ) async {
    final sesionStore = SesionStore(
      almacenamientoSeguro: MemoriaAlmacenamientoSeguro(),
    )..restaurando = true;
    final authApi = AuthApi(apiClient: ApiClient(sesionStore: sesionStore));

    await tester.pumpWidget(
      CosmoflowMobileApp(
        sesionStore: sesionStore,
        authApi: authApi,
        restaurarAlIniciar: false,
      ),
    );
    await tester.pump();
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    expect(find.text('Iniciar sesión'), findsNothing);

    sesionStore
      ..establecerSesion(
        accessToken: 'jwt-test',
        usuario: const UsuarioSesion(
          id: 1,
          nombre: 'Ana',
          email: 'ana@cosmoflow.com',
          emailVerificado: true,
        ),
      )
      ..restaurando = false;
    await tester.pumpAndSettle();

    expect(find.text('Iniciar sesión'), findsNothing);
    expect(find.text('Nada pendiente'), findsOneWidget);
  });

  testWidgets(
    'Deep link cosmoflow://login-callback redirige sin mostrar ErrorScreen',
    (WidgetTester tester) async {
      final almacenamiento = MemoriaAlmacenamientoSeguro();
      final sesionStore = SesionStore(almacenamientoSeguro: almacenamiento);
      final apiClient = ApiClient(sesionStore: sesionStore);
      final authApi = AuthApi(apiClient: apiClient);

      sesionStore.establecerSesion(
        accessToken: 'jwt-test',
        usuario: const UsuarioSesion(
          id: 1,
          nombre: 'Ana',
          email: 'ana@cosmoflow.com',
          emailVerificado: true,
        ),
      );

      await tester.pumpWidget(
        CosmoflowMobileApp(
          sesionStore: sesionStore,
          authApi: authApi,
          restaurarAlIniciar: false,
        ),
      );
      await tester.pumpAndSettle();

      await tester.binding.defaultBinaryMessenger.handlePlatformMessage(
        'flutter/navigation',
        const JSONMethodCodec().encodeMethodCall(
          const MethodCall('pushRouteInformation', <String, dynamic>{
            'location': 'cosmoflow://login-callback/?refreshToken=token-muy-largo-de-prueba',
          }),
        ),
        (_) {},
      );
      await tester.pumpAndSettle();

      expect(find.text('Page Not Found'), findsNothing);
      expect(find.text('Nada pendiente'), findsOneWidget);
    },
  );
}
