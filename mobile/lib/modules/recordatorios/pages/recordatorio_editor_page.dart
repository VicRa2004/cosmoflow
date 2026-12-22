import 'package:flutter/material.dart';

import '../../../core/widgets/avisos.dart';
import '../../../core/widgets/estados.dart';
import '../../../core/widgets/pagina_editor.dart';
import '../../organizaciones/api/organizaciones_api.dart';
import '../../organizaciones/models/organizacion_models.dart';
import '../api/recordatorios_api.dart';
import '../models/recordatorio_model.dart';
import '../widgets/recordatorio_fila.dart';
import '../widgets/recordatorio_form.dart';

/// `/recordatorios/nuevo` y `/recordatorios/:id/editar` a pantalla completa.
class RecordatorioEditorPage extends StatefulWidget {
  const RecordatorioEditorPage({
    super.key,
    required this.recordatoriosApi,
    required this.organizacionesApi,
    this.id,
    this.recordatorio,
  });

  final RecordatoriosApi recordatoriosApi;
  final OrganizacionesApi organizacionesApi;

  /// `null` al crear.
  final int? id;

  /// El de la lista, para no volver a pedirlo.
  final RecordatorioDto? recordatorio;

  @override
  State<RecordatorioEditorPage> createState() => _RecordatorioEditorPageState();
}

class _RecordatorioEditorPageState extends State<RecordatorioEditorPage> {
  final _form = GlobalKey<RecordatorioFormState>();
  late RecordatorioDto? _recordatorio = widget.recordatorio;
  List<OrganizacionDto> _organizaciones = const <OrganizacionDto>[];
  bool _cargando = false;
  String? _error;

  bool get _editando => widget.id != null;

  @override
  void initState() {
    super.initState();
    _cargar();
  }

  Future<void> _cargar() async {
    setState(() {
      _cargando = true;
      _error = null;
    });
    try {
      if (_editando) {
        _recordatorio ??= await widget.recordatoriosApi.obtenerUno(widget.id!);
      } else {
        _organizaciones = (await widget.organizacionesApi.obtenerTodas()).datos;
      }
    } catch (_) {
      // Sin organizaciones se puede crear igualmente uno personal.
      if (_editando) _error = 'No se pudo cargar el recordatorio.';
    } finally {
      if (mounted) setState(() => _cargando = false);
    }
  }

  Future<bool> _guardar() async {
    final valores = _form.currentState?.validar();
    if (valores == null) return false;
    final error = valores.validar();
    if (error != null) {
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(error)));
      return false;
    }
    final datos = valores.aPayload(editando: _editando);
    return ejecutarConAviso(
      context,
      () => _editando
          ? widget.recordatoriosApi.actualizar(widget.id!, datos)
          : widget.recordatoriosApi.crear(datos),
      error: 'No se pudo guardar el recordatorio.',
      exito: _editando ? 'Recordatorio actualizado.' : 'Recordatorio creado.',
    );
  }

  @override
  Widget build(BuildContext context) {
    final titulo = _editando ? 'Editar recordatorio' : 'Nuevo recordatorio';
    final r = _recordatorio;
    if (_cargando || (_editando && r == null)) {
      return Scaffold(
        appBar: AppBar(leading: const CloseButton(), title: Text(titulo)),
        body: _cargando
            ? const EstadoCargando()
            : EstadoError(
                mensaje: _error ?? 'No se encontró el recordatorio.',
                onReintentar: _cargar,
              ),
      );
    }
    // Desde la búsqueda se llega también a los de la organización que solo puede ver.
    if (r != null && !r.puedeEditar) {
      return Scaffold(
        appBar: AppBar(
          leading: const CloseButton(),
          title: const Text('Recordatorio'),
        ),
        body: SingleChildScrollView(
          child: RecordatorioFila(recordatorio: r, onAccion: (_) {}),
        ),
      );
    }
    return PaginaEditor(
      titulo: titulo,
      onGuardar: _guardar,
      builder: (onCambio) => RecordatorioForm(
        key: _form,
        inicial: r == null
            ? RecordatorioFormValores.vacio()
            : RecordatorioFormValores.desde(r),
        zonaHoraria: r?.zonaHoraria,
        organizaciones: _organizaciones,
        cargarMiembros: widget.organizacionesApi.obtenerMiembros,
        onCambio: onCambio,
      ),
    );
  }
}
