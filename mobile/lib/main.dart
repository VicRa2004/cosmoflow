import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import 'core/api/api_client.dart';
import 'core/auth/sesion_store.dart';
import 'core/notificaciones/notificaciones_locales.dart';
import 'core/notificaciones/recordatorios_service.dart';
import 'core/offline/almacen_sqlite.dart';
import 'core/offline/cola_sin_conexion.dart';
import 'core/offline/conectividad_service.dart';
import 'core/offline/notas_local_store.dart';
import 'core/offline/sincronizador_offline.dart';
import 'core/offline/tareas_local_store.dart';
import 'core/push/push_service.dart';
import 'core/router/app_router.dart';
import 'core/theme/tema_app.dart';
import 'core/tiempo_real/eventos_en_vivo.dart';
import 'modules/auth/api/auth_api.dart';
import 'modules/auth/services/oauth_google_service.dart';
import 'modules/notas/api/notas_api.dart';
import 'modules/organizaciones/api/organizaciones_api.dart';
import 'modules/plantillas/api/plantillas_api.dart';
import 'modules/tags/api/tags_api.dart';
import 'modules/tareas/api/tareas_api.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();

  final sesionStore = SesionStore();
  final apiClient = ApiClient(sesionStore: sesionStore);
  final notificacionesLocales = NotificacionesLocales(sesionStore: sesionStore);
  final push = await _iniciarPush(apiClient, notificacionesLocales);
  final recordatorios = RecordatoriosService(
    apiClient: apiClient,
    notificacionesLocales: notificacionesLocales,
  )..iniciar();

  final almacen = SqfliteAlmacenLocal();
  final conectividad = ConectividadService();
  final cola = ColaSinConexion(
    apiClient: apiClient,
    almacen: almacen,
    conectividad: conectividad,
  );
  // Vive lo que la app: se conecta y desconecta solo.
  EventosEnVivo(apiClient: apiClient, conectividad: conectividad).iniciar();
  final notasLocal = NotasLocalStore(almacen: almacen, cola: cola);
  final tareasLocal = TareasLocalStore(almacen: almacen, cola: cola);

  final authApi = AuthApi(
    apiClient: apiClient,
    push: push,
    recordatorios: recordatorios,
    almacen: almacen,
    cola: cola,
  );
  final tareasApi = TareasApi(
    apiClient: apiClient,
    cola: cola,
    local: tareasLocal,
    conectividad: conectividad,
    recordatorios: recordatorios,
  );
  final notasApi = NotasApi(
    apiClient: apiClient,
    cola: cola,
    local: notasLocal,
    conectividad: conectividad,
  );
  final tagsApi = TagsApi(
    apiClient: apiClient,
    almacen: almacen,
    conectividad: conectividad,
  );
  final organizacionesApi = OrganizacionesApi(apiClient: apiClient);
  final plantillasApi = PlantillasApi(apiClient: apiClient);
  final sincronizador = SincronizadorOffline(
    apiClient: apiClient,
    authApi: authApi,
    almacen: almacen,
    cola: cola,
    conectividad: conectividad,
    recordatorios: recordatorios,
  );

  runApp(
    CosmoflowMobileApp(
      sesionStore: sesionStore,
      authApi: authApi,
      tareasApi: tareasApi,
      notasApi: notasApi,
      tagsApi: tagsApi,
      organizacionesApi: organizacionesApi,
      plantillasApi: plantillasApi,
      cola: cola,
      conectividad: conectividad,
      sincronizador: sincronizador,
      push: push,
      notificacionesLocales: notificacionesLocales,
      recordatorios: recordatorios,
    ),
  );
}

/// Sin configuración de Firebase (p. ej. iOS sin GoogleService-Info.plist) la app
/// funciona igual, solo sin notificaciones push.
Future<PushService?> _iniciarPush(
  ApiClient apiClient,
  NotificacionesLocales notificacionesLocales,
) async {
  try {
    await Firebase.initializeApp();
  } catch (e) {
    debugPrint('Firebase no configurado, push desactivado: $e');
    return null;
  }
  return PushService(
    apiClient: apiClient,
    notificacionesLocales: notificacionesLocales,
  )..iniciar();
}

/// Raíz de la aplicación móvil Cosmoflow.
class CosmoflowMobileApp extends StatefulWidget {
  const CosmoflowMobileApp({
    super.key,
    required this.sesionStore,
    required this.authApi,
    this.tareasApi,
    this.notasApi,
    this.tagsApi,
    this.organizacionesApi,
    this.plantillasApi,
    this.cola,
    this.conectividad,
    this.sincronizador,
    this.push,
    this.notificacionesLocales,
    this.recordatorios,
    this.oauthGoogleService,
    this.restaurarAlIniciar = true,
  });

  final SesionStore sesionStore;
  final AuthApi authApi;
  final TareasApi? tareasApi;
  final NotasApi? notasApi;
  final TagsApi? tagsApi;
  final OrganizacionesApi? organizacionesApi;
  final PlantillasApi? plantillasApi;
  final OAuthGoogleService? oauthGoogleService;

  /// Cola offline, detección de conectividad y sincronizador Push→Pull.
  final ColaSinConexion? cola;
  final ConectividadService? conectividad;
  final SincronizadorOffline? sincronizador;
  final PushService? push;
  final NotificacionesLocales? notificacionesLocales;
  final RecordatoriosService? recordatorios;
  final bool restaurarAlIniciar;

  @override
  State<CosmoflowMobileApp> createState() => _CosmoflowMobileAppState();
}

class _CosmoflowMobileAppState extends State<CosmoflowMobileApp>
    with WidgetsBindingObserver {
  late final GoRouter _router;
  late final OAuthGoogleService _oauthGoogleService;
  Timer? _reintentos;
  bool _sincronizando = false;
  String? _ultimoToken;

  @override
  void initState() {
    super.initState();
    _oauthGoogleService = widget.oauthGoogleService ?? OAuthGoogleService();
    _oauthGoogleService.iniciarListenerGlobal(authApi: widget.authApi);

    final apiClient = widget.authApi.apiClient;
    final tareasApi = widget.tareasApi ?? TareasApi(apiClient: apiClient);
    final notasApi = widget.notasApi ?? NotasApi(apiClient: apiClient);
    final tagsApi = widget.tagsApi ?? TagsApi(apiClient: apiClient);
    final organizacionesApi =
        widget.organizacionesApi ?? OrganizacionesApi(apiClient: apiClient);
    final plantillasApi =
        widget.plantillasApi ?? PlantillasApi(apiClient: apiClient);

    // Antes de crear el router: arranca en `/cargando` y no muestra el login.
    if (widget.restaurarAlIniciar) widget.sesionStore.restaurando = true;
    _router = crearAppRouter(
      sesionStore: widget.sesionStore,
      authApi: widget.authApi,
      tareasApi: tareasApi,
      notasApi: notasApi,
      tagsApi: tagsApi,
      organizacionesApi: organizacionesApi,
      plantillasApi: plantillasApi,
      push: widget.push,
      recordatorios: widget.recordatorios,
      cola: widget.cola,
      sincronizador: widget.sincronizador,
      cargarDatosIniciales: widget.restaurarAlIniciar,
    );
    widget.push?.vincularNavegador(_abrirDesdeNotificacion);
    widget.notificacionesLocales?.vincularNavegador(_abrirDesdeNotificacion);

    _ultimoToken = widget.sesionStore.accessToken;
    widget.sesionStore.addListener(_onCambioSesion);

    if (widget.cola != null) {
      unawaited(_iniciarOffline());
      WidgetsBinding.instance.addObserver(this);
      _reintentos = Timer.periodic(
        const Duration(seconds: 30),
        (_) => _sincronizar(),
      );
    }

    if (widget.restaurarAlIniciar) {
      widget.authApi
          .restaurarSesion()
          .whenComplete(() => widget.sesionStore.restaurando = false)
          .then(
            (ok) => _sincronizar(forzarPull: ok, forzarRecordatorios: true),
          );
    }
  }

  Future<void> _iniciarOffline() async {
    await widget.cola?.cargar();
    final conn = widget.conectividad;
    if (conn != null) {
      conn.onReconectar = () =>
          _sincronizar(forzarPull: true, forzarRecordatorios: true);
      await conn.iniciar();
    }
  }

  void _onCambioSesion() {
    final tokenActual = widget.sesionStore.accessToken;
    final huboLogin = _ultimoToken == null && tokenActual != null;
    _ultimoToken = tokenActual;
    if (huboLogin && !widget.sesionStore.restaurando) {
      unawaited(widget.cola?.cargar());
      unawaited(_sincronizar(forzarPull: true, forzarRecordatorios: true));
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _sincronizar(forzarPull: true, forzarRecordatorios: true);
    }
  }

  /// Ejecuta el ciclo Push→Pull→Recordatorios serializado.
  Future<void> _sincronizar({
    bool forzarPull = false,
    bool forzarRecordatorios = false,
  }) async {
    final sesion = widget.sesionStore;
    if (!sesion.isAutenticado || _sincronizando) return;
    final uid = sesion.usuario?.id;
    if (uid == null) return;

    final sinc = widget.sincronizador;
    final cola = widget.cola;
    if (sinc == null && cola == null) return;

    _sincronizando = true;
    try {
      if (sinc != null) {
        await sinc.sincronizar(
          forzarPull: forzarPull,
          forzarRecordatorios: forzarRecordatorios,
        );
      } else if (cola != null) {
        if (sesion.sinConexion && !await widget.authApi.restaurarSesion()) {
          return;
        }
        final enviadas = await cola.sincronizar();
        await widget.recordatorios?.sincronizar(
          forzar: forzarRecordatorios || enviadas > 0,
        );
      }
    } finally {
      _sincronizando = false;
    }
  }

  void _abrirDesdeNotificacion(String ruta) {
    WidgetsBinding.instance
      ..addPostFrameCallback((_) {
        if (mounted) _router.push(ruta);
      })
      ..scheduleFrame();
  }

  @override
  void dispose() {
    widget.sesionStore.removeListener(_onCambioSesion);
    _oauthGoogleService.dispose();
    _reintentos?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    _router.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: widget.sesionStore,
      builder: (context, _) {
        return MaterialApp.router(
          title: 'Cosmoflow',
          debugShowCheckedModeBanner: false,
          theme: TemaApp.claro,
          darkTheme: TemaApp.oscuro,
          themeMode: widget.sesionStore.modoTema,
          routerConfig: _router,
        );
      },
    );
  }
}
