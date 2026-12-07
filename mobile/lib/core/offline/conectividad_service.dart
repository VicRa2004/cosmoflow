import 'dart:async';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/foundation.dart';

/// Detecta de forma reactiva si el dispositivo tiene conectividad de red,
/// evitando esperar timeouts largos de HTTP cuando se pierde la señal.
class ConectividadService extends ChangeNotifier {
  ConectividadService({
    bool? estadoInicial,
    Stream<bool>? streamCambios,
    this.onReconectar,
  }) : _tieneRed = estadoInicial ?? true,
       _usaNativo = estadoInicial == null && streamCambios == null,
       _streamPersonalizado = streamCambios;

  final bool _usaNativo;
  final Stream<bool>? _streamPersonalizado;
  VoidCallback? onReconectar;

  bool _tieneRed;
  bool _iniciado = false;
  StreamSubscription<List<ConnectivityResult>>? _subNativa;
  StreamSubscription<bool>? _subCustom;

  bool get tieneRed => _tieneRed;

  /// Empieza a escuchar cambios de red. En pruebas con stream/estado inyectado
  /// no invoca canales nativos de `connectivity_plus`.
  Future<void> iniciar() async {
    if (_iniciado) return;
    _iniciado = true;

    if (_streamPersonalizado != null) {
      _subCustom = _streamPersonalizado.listen(_actualizarEstado);
      return;
    }
    if (!_usaNativo) return;

    try {
      final connectivity = Connectivity();
      final inicial = await connectivity.checkConnectivity();
      _actualizarEstado(_hayRedEn(inicial), notificarReconexion: false);
      _subNativa = connectivity.onConnectivityChanged.listen((resultados) {
        _actualizarEstado(_hayRedEn(resultados));
      });
    } catch (e) {
      debugPrint('Conectividad nativa no disponible: $e');
    }
  }

  static bool _hayRedEn(List<ConnectivityResult> resultados) =>
      resultados.any((r) => r != ConnectivityResult.none);

  void marcarSinRed() => _actualizarEstado(false, notificarReconexion: false);

  void marcarConRed() => _actualizarEstado(true, notificarReconexion: true);

  void _actualizarEstado(bool nuevoEstado, {bool notificarReconexion = true}) {
    final cambio = _tieneRed != nuevoEstado;
    if (!cambio) return;
    final veniaDeOffline = !_tieneRed;
    _tieneRed = nuevoEstado;
    notifyListeners();
    if (notificarReconexion && veniaDeOffline && nuevoEstado) {
      onReconectar?.call();
    }
  }

  @override
  void dispose() {
    _subNativa?.cancel();
    _subCustom?.cancel();
    super.dispose();
  }
}
