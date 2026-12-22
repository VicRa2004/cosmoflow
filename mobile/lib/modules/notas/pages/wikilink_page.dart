import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/auth/sesion_store.dart';
import '../../../core/widgets/avisos.dart';
import '../../../core/widgets/estados.dart';
import '../api/notas_api.dart';
import '../models/nota_model.dart';
import 'nota_editor_page.dart';

/// Destino de un `[[wikilink]]` (`/notas/enlace?titulo=...&proyectoId=...`):
/// abre la nota con ese título o, si no existe, ofrece crearla.
class WikilinkPage extends StatefulWidget {
  const WikilinkPage({
    super.key,
    required this.titulo,
    required this.sesionStore,
    required this.notasApi,
    this.proyectoId,
  });

  final String titulo;
  final SesionStore sesionStore;
  final NotasApi notasApi;
  final int? proyectoId;

  @override
  State<WikilinkPage> createState() => _WikilinkPageState();
}

class _WikilinkPageState extends State<WikilinkPage> {
  bool _cargando = true;
  bool _creando = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _resolver();
  }

  Future<void> _resolver() async {
    setState(() {
      _cargando = true;
      _error = null;
    });
    try {
      final pagina = await widget.notasApi.obtenerTodos(
        titulo: widget.titulo,
        proyectoId: widget.proyectoId,
        limite: 1,
      );
      if (!mounted) return;
      if (pagina.datos.isNotEmpty) {
        final nota = pagina.datos.first;
        context.pushReplacement(
          '/notas/${nota.id}',
          extra: NotaEditorArgs(nota: nota, proyectoId: widget.proyectoId),
        );
        return;
      }
      setState(() => _cargando = false);
    } catch (_) {
      if (mounted) {
        setState(() {
          _cargando = false;
          _error = 'No se pudo buscar la nota «${widget.titulo}».';
        });
      }
    }
  }

  Future<void> _crear() async {
    if (_creando) return;
    setState(() => _creando = true);
    NotaDto? creada;
    try {
      final ok = await ejecutarConAviso(
        context,
        () async => creada = await widget.notasApi.crear(
          titulo: widget.titulo,
          proyectoId: widget.proyectoId,
        ),
        error: 'No se pudo crear la nota.',
      );
      if (ok && creada != null && mounted) {
        context.pushReplacement(
          '/notas/${creada!.id}',
          extra: NotaEditorArgs(nota: creada, proyectoId: widget.proyectoId),
        );
      }
    } finally {
      if (mounted) setState(() => _creando = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final puedeCrear = widget.sesionStore.puede('notas:crear');

    return Scaffold(
      appBar: AppBar(title: Text(widget.titulo)),
      body: SafeArea(
        child: _cargando
            ? const EstadoCargando()
            : _error != null
            ? EstadoError(mensaje: _error!, onReintentar: _resolver)
            : EstadoVacio(
                icono: LucideIcons.filePlus,
                titulo: 'No hay ninguna nota «${widget.titulo}»',
                mensaje: widget.proyectoId != null
                    ? 'Se buscó en las notas de este proyecto.'
                    : 'Se buscó en tus notas personales.',
                accion: puedeCrear
                    ? FilledButton.icon(
                        onPressed: _creando ? null : _crear,
                        icon: const Icon(LucideIcons.plus, size: 18),
                        label: Text(
                          _creando ? 'Creando…' : 'Crear «${widget.titulo}»',
                        ),
                      )
                    : null,
              ),
      ),
    );
  }
}
