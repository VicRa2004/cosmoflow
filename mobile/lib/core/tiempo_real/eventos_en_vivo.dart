import 'dart:async';
import 'dart:math';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/widgets.dart';

import '../../modules/notificaciones/api/notificaciones_api.dart';
import '../api/api_client.dart';
import '../offline/conectividad_service.dart';
import 'analizador_sse.dart';

export 'analizador_sse.dart' show RecursoEnVivo;

/// Una sola conexión a `GET /api/eventos` (SSE) mientras haya sesión, red y la app
/// esté en primer plano. Las pantallas escuchan [cambios] y vuelven a pedir lo suyo.
class EventosEnVivo with WidgetsBindingObserver {
  EventosEnVivo({required this.apiClient, required this.conectividad});

  static const Duration esperaInicial = Duration(seconds: 5);
  static const Duration esperaMaxima = Duration(seconds: 60);

  /// Tiempo conectada sin cortes para que la espera vuelva a la inicial: un
  /// proxy que corta poco después de conectar no debe recargar cada 5 s.
  static const Duration conexionEstable = Duration(seconds: 60);

  /// El servidor late cada 25 s: más silencio que esto es una conexión muerta.
  static const Duration silencioMaximo = Duration(seconds: 60);

  /// Ventana en la que varios avisos del mismo recurso se juntan en uno.
  static const Duration agrupar = Duration(milliseconds: 500);

  /// Un contador por recurso; sube cuando hay que recargarlo.
  static final Map<RecursoEnVivo, ValueNotifier<int>> cambios = {
    for (final r in RecursoEnVivo.values)
      r: r == RecursoEnVivo.notificaciones
          ? NotificacionesApi.cambiosExternos
          : ValueNotifier<int>(0),
  };

  final ApiClient apiClient;
  final ConectividadService conectividad;

  final Map<RecursoEnVivo, Timer> _avisos = <RecursoEnVivo, Timer>{};
  int? _usuarioId;
  bool _enPrimerPlano = true;
  CancelToken? _peticion;
  StreamSubscription<Uint8List>? _stream;
  Timer? _silencio;
  Timer? _reintento;
  Timer? _estable;
  Duration _espera = esperaInicial;

  void iniciar() {
    final estado = WidgetsBinding.instance.lifecycleState;
    _enPrimerPlano =
        estado == null ||
        estado == AppLifecycleState.resumed ||
        estado == AppLifecycleState.inactive;
    WidgetsBinding.instance.addObserver(this);
    apiClient.sesionStore.addListener(_evaluar);
    conectividad.addListener(_evaluar);
    _evaluar();
  }

  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    apiClient.sesionStore.removeListener(_evaluar);
    conectividad.removeListener(_evaluar);
    _detener();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // `inactive` (diálogo del sistema, barra de avisos) no es segundo plano.
    if (state == AppLifecycleState.inactive) return;
    _enPrimerPlano = state == AppLifecycleState.resumed;
    _evaluar();
  }

  /// Arranca, corta o cambia de usuario según las condiciones actuales.
  void _evaluar() {
    final sesion = apiClient.sesionStore;
    final deseado =
        _enPrimerPlano && conectividad.tieneRed && sesion.accessToken != null
        ? sesion.usuario?.id
        : null;
    if (deseado == _usuarioId) return;
    _detener();
    _usuarioId = deseado;
    if (deseado != null) _conectar();
  }

  Future<void> _conectar() async {
    final peticion = _peticion = CancelToken();
    _vigilar(peticion);
    try {
      final respuesta = await apiClient.dio.get<ResponseBody>(
        '/eventos',
        cancelToken: peticion,
        options: Options(
          responseType: ResponseType.stream,
          // El límite de dio cortaría entre latidos; lo sustituye [_vigilar].
          receiveTimeout: Duration.zero,
          headers: <String, dynamic>{'Accept': 'text/event-stream'},
        ),
      );
      if (peticion != _peticion) return;
      final analizador = AnalizadorSse();
      var vivo = false;
      _stream = respuesta.data!.stream.listen(
        (trozo) {
          _vigilar(peticion);
          if (!vivo) {
            vivo = true;
            _estable = Timer(conexionEstable, () => _espera = esperaInicial);
            // Pudo cambiar cualquier cosa mientras no había conexión.
            RecursoEnVivo.values.forEach(_avisar);
          }
          analizador.agregar(trozo).forEach(_avisar);
        },
        onError: (Object _) => _reintentar(peticion),
        onDone: () => _reintentar(peticion),
        cancelOnError: true,
      );
    } catch (e) {
      // Un 4xx/5xx trae el cuerpo sin leer: se suelta el socket.
      final cuerpo = e is DioException ? e.response?.data : null;
      if (cuerpo is ResponseBody) {
        unawaited(cuerpo.stream.listen(null).cancel());
      }
      _reintentar(peticion);
    }
  }

  void _vigilar(CancelToken peticion) {
    _silencio?.cancel();
    _silencio = Timer(silencioMaximo, () => _reintentar(peticion));
  }

  void _reintentar(CancelToken peticion) {
    // Una petición ya descartada no programa nada.
    if (peticion != _peticion) return;
    _cortar();
    // Variación para que no reconecten todos a la vez tras caer el servidor.
    _reintento = Timer(_espera * (1 + Random().nextDouble() * 0.2), _conectar);
    final doble = _espera * 2;
    _espera = doble > esperaMaxima ? esperaMaxima : doble;
  }

  void _cortar() {
    _silencio?.cancel();
    _estable?.cancel();
    _stream?.cancel();
    _stream = null;
    final peticion = _peticion;
    _peticion = null;
    peticion?.cancel();
  }

  void _detener() {
    _cortar();
    _reintento?.cancel();
    for (final aviso in _avisos.values) {
      aviso.cancel();
    }
    _avisos.clear();
    _usuarioId = null;
    _espera = esperaInicial;
  }

  void _avisar(RecursoEnVivo recurso) {
    _avisos[recurso] ??= Timer(agrupar, () {
      _avisos.remove(recurso);
      cambios[recurso]!.value++;
    });
  }
}
