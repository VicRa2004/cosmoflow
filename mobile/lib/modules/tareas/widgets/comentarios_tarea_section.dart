import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/theme/colores_noche_indigo.dart';
import '../../../core/theme/tema_app.dart';
import '../../../core/widgets/avatar_usuario.dart';
import '../../../core/widgets/avisos.dart';
import '../../../core/widgets/confirmar.dart';
import '../../../core/widgets/contenido_markdown.dart';
import '../../../core/widgets/tarjeta_seccion.dart';
import '../api/comentarios_api.dart';
import '../models/tarea_model.dart';
import 'tarea_form.dart';

/// Sección de comentarios en Markdown (hilos de 1 nivel y menciones `@`)
/// dentro del detalle de una tarea.
class ComentariosTareaSection extends StatefulWidget {
  const ComentariosTareaSection({
    super.key,
    required this.tarea,
    required this.comentariosApi,
    this.yoId,
    this.miembros = const <ResponsableCandidato>[],
    this.cargarAlIniciar = true,
  });

  final TareaDto tarea;
  final ComentariosApi comentariosApi;
  final int? yoId;
  final List<ResponsableCandidato> miembros;
  final bool cargarAlIniciar;

  @override
  State<ComentariosTareaSection> createState() =>
      _ComentariosTareaSectionState();
}

class _ComentariosTareaSectionState extends State<ComentariosTareaSection> {
  final TextEditingController _nuevo = TextEditingController();
  List<ComentarioTareaDto> _comentarios = const <ComentarioTareaDto>[];
  int _pagina = 1;
  int _totalPaginas = 1;
  int _totalElementos = 0;
  bool _cargando = false;
  bool _cargandoMas = false;
  bool _enviando = false;
  String? _error;
  int? _respondiendoPadreId;
  String? _respondiendoNombre;
  int? _editandoId;
  ({int inicio, String consulta})? _consultaMencion;
  Map<String, int> _menciones = <String, int>{};

  @override
  void initState() {
    super.initState();
    if (widget.cargarAlIniciar) _cargar();
  }

  @override
  void dispose() {
    _nuevo.dispose();
    super.dispose();
  }

  Future<void> _cargar({int pagina = 1, bool anexar = false}) async {
    setState(() {
      if (anexar) {
        _cargandoMas = true;
      } else {
        _cargando = _comentarios.isEmpty;
        _error = null;
      }
    });
    try {
      final res = await widget.comentariosApi.obtenerTodos(
        widget.tarea.id,
        pagina: pagina,
      );
      if (mounted) {
        setState(() {
          _comentarios = anexar
              ? <ComentarioTareaDto>[..._comentarios, ...res.datos]
              : res.datos;
          _pagina = res.pagina;
          _totalPaginas = res.totalPaginas;
          _totalElementos = res.totalElementos;
        });
      }
    } catch (_) {
      if (mounted && !anexar && _comentarios.isEmpty) {
        setState(() => _error = 'No se pudieron cargar los comentarios.');
      }
    } finally {
      if (mounted) {
        setState(() {
          _cargando = false;
          _cargandoMas = false;
        });
      }
    }
  }

  void _actualizarMencion(String texto) {
    if (widget.miembros.isEmpty) {
      if (_consultaMencion != null) setState(() => _consultaMencion = null);
      return;
    }
    final sel = _nuevo.selection.baseOffset;
    final cursor = sel >= 0 ? sel : texto.length;
    final consulta = detectarConsultaMencionEnCursor(texto, cursor);
    if (consulta != _consultaMencion) {
      setState(() => _consultaMencion = consulta);
    }
  }

  void _seleccionarMencion(ResponsableCandidato miembro) {
    final activa = _consultaMencion;
    if (activa == null) return;
    final texto = _nuevo.text;
    final sel = _nuevo.selection.baseOffset;
    final cursor = (sel >= 0 ? sel : texto.length).clamp(
      activa.inicio,
      texto.length,
    );
    final antes = texto.substring(0, activa.inicio);
    final despues = texto.substring(cursor);
    final insercion = '@${miembro.nombre} ';
    final actualizado = '$antes$insercion$despues';
    final nuevoCursor = antes.length + insercion.length;

    _menciones[miembro.nombre] = miembro.id;
    _nuevo.value = TextEditingValue(
      text: actualizado,
      selection: TextSelection.collapsed(offset: nuevoCursor),
    );
    setState(() => _consultaMencion = null);
  }

  void _iniciarRespuesta(int hiloId, ComentarioTareaDto objetivo) {
    final etiquetar =
        widget.tarea.organizacionId != null &&
        objetivo.padreId != null &&
        objetivo.autorId != widget.yoId;
    final prefijo = etiquetar ? '@${objetivo.autorNombre} ' : '';
    setState(() {
      _editandoId = null;
      _respondiendoPadreId = hiloId;
      _respondiendoNombre = objetivo.autorNombre;
      _menciones = etiquetar
          ? <String, int>{objetivo.autorNombre: objetivo.autorId}
          : <String, int>{};
      _nuevo.text = prefijo;
      _nuevo.selection = TextSelection.collapsed(offset: prefijo.length);
      _consultaMencion = null;
    });
  }

  void _iniciarEdicion(ComentarioTareaDto comentario) {
    final deserializado = deserializarMencionesParaEditor(comentario.contenido);
    setState(() {
      _respondiendoPadreId = null;
      _respondiendoNombre = null;
      _editandoId = comentario.id;
      _menciones = Map<String, int>.from(deserializado.menciones);
      _nuevo.text = deserializado.texto;
      _nuevo.selection = TextSelection.collapsed(
        offset: deserializado.texto.length,
      );
      _consultaMencion = null;
    });
  }

  void _cancelarModo() {
    setState(() {
      _respondiendoPadreId = null;
      _respondiendoNombre = null;
      _editandoId = null;
      _consultaMencion = null;
      _menciones = <String, int>{};
      _nuevo.clear();
    });
  }

  Future<void> _enviar() async {
    final texto = _nuevo.text.trim();
    if (texto.isEmpty || _enviando) return;
    final serializado = serializarMencionesDesdeEditor(
      texto,
      mencionesSeleccionadas: _menciones,
      miembros: widget.miembros,
    );
    setState(() => _enviando = true);
    try {
      final ok = await ejecutarConAviso(context, () async {
        if (_editandoId != null) {
          await widget.comentariosApi.actualizar(
            widget.tarea.id,
            _editandoId!,
            contenido: serializado,
          );
        } else {
          await widget.comentariosApi.crear(
            widget.tarea.id,
            contenido: serializado,
            padreId: _respondiendoPadreId,
          );
        }
      }, error: 'No se pudo guardar el comentario.');
      if (ok && mounted) {
        _cancelarModo();
        await _cargar();
      }
    } finally {
      if (mounted) setState(() => _enviando = false);
    }
  }

  Future<void> _eliminar(ComentarioTareaDto c, int cantidadRespuestas) async {
    final ok = await confirmar(
      context,
      titulo: '¿Eliminar comentario?',
      mensaje: cantidadRespuestas > 0
          ? 'Se borrará junto con $cantidadRespuestas ${cantidadRespuestas == 1 ? 'respuesta' : 'respuestas'}.'
          : 'El comentario se borrará definitivamente.',
      accion: 'Eliminar',
    );
    if (!ok || !mounted) return;
    final borrado = await ejecutarConAviso(
      context,
      () => widget.comentariosApi.eliminar(widget.tarea.id, c.id),
      error: 'No se pudo eliminar el comentario.',
    );
    if (borrado && mounted) await _cargar();
  }

  @override
  Widget build(BuildContext context) {
    final colores = context.colores;
    final textTheme = Theme.of(context).textTheme;
    final hilos = agruparHilosComentarios(_comentarios);
    final sugerencias = _consultaMencion == null
        ? const <ResponsableCandidato>[]
        : widget.miembros
              .where(
                (m) => m.nombre.toLowerCase().contains(
                  _consultaMencion!.consulta.trim().toLowerCase(),
                ),
              )
              .take(6)
              .toList(growable: false);
    final total = _totalElementos > 0 ? _totalElementos : _comentarios.length;
    final tieneMas = _pagina < _totalPaginas;

    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 6, 16, 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              const IconoCaja(
                icono: LucideIcons.messageSquare,
                dimension: 28,
                tamanoIcono: 15,
                radio: TemaApp.radioPequeno,
              ),
              const SizedBox(width: 10),
              Text(
                total == 0 ? 'Comentarios' : 'Comentarios ($total)',
                style: textTheme.titleMedium,
              ),
            ],
          ),
          const SizedBox(height: 14),
          if (_cargando)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 16),
              child: Center(child: CircularProgressIndicator(strokeWidth: 2)),
            )
          else if (_error != null)
            TextButton.icon(
              onPressed: _cargar,
              icon: const Icon(LucideIcons.refreshCw, size: 15),
              label: Text('$_error Reintentar'),
            )
          else if (_comentarios.isEmpty)
            Text(
              'Aún no hay comentarios. Escribe el primero abajo.',
              style: textTheme.bodySmall?.copyWith(color: colores.tintaTenue),
            )
          else
            for (var i = 0; i < hilos.raices.length; i++) ...<Widget>[
              _ItemComentario(
                comentario: hilos.raices[i],
                propio: hilos.raices[i].autorId == widget.yoId,
                onResponder: () =>
                    _iniciarRespuesta(hilos.raices[i].id, hilos.raices[i]),
                onEditar: () => _iniciarEdicion(hilos.raices[i]),
                onEliminar: () => _eliminar(
                  hilos.raices[i],
                  hilos.respuestasPorPadre[hilos.raices[i].id]?.length ?? 0,
                ),
              ),
              if (hilos.respuestasPorPadre[hilos.raices[i].id]
                  case final resps?)
                Container(
                  margin: const EdgeInsets.only(left: 16, top: 10, bottom: 4),
                  padding: const EdgeInsets.only(left: 12),
                  decoration: BoxDecoration(
                    border: Border(
                      left: BorderSide(color: colores.bordeFuerte, width: 2),
                    ),
                  ),
                  child: Column(
                    children: <Widget>[
                      for (var j = 0; j < resps.length; j++) ...<Widget>[
                        _ItemComentario(
                          comentario: resps[j],
                          propio: resps[j].autorId == widget.yoId,
                          esRespuesta: true,
                          onResponder: () =>
                              _iniciarRespuesta(hilos.raices[i].id, resps[j]),
                          onEditar: () => _iniciarEdicion(resps[j]),
                          onEliminar: () => _eliminar(resps[j], 0),
                        ),
                        if (j < resps.length - 1) const SizedBox(height: 10),
                      ],
                    ],
                  ),
                ),
              if (i < hilos.raices.length - 1)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 12),
                  child: Divider(),
                ),
            ],
          if (tieneMas)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: OutlinedButton(
                onPressed: _cargandoMas
                    ? null
                    : () => _cargar(pagina: _pagina + 1, anexar: true),
                child: Text(_cargandoMas ? 'Cargando…' : 'Cargar más'),
              ),
            ),
          const SizedBox(height: 14),
          if (_editandoId != null || _respondiendoNombre != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Container(
                padding: const EdgeInsets.fromLTRB(12, 6, 4, 6),
                decoration: BoxDecoration(
                  color: colores.indigoSuave,
                  borderRadius: BorderRadius.circular(TemaApp.radioChip),
                  border: Border.all(
                    color: colores.indigoMarca.withValues(alpha: 0.25),
                  ),
                ),
                child: Row(
                  children: <Widget>[
                    Icon(
                      _editandoId != null
                          ? LucideIcons.pencil
                          : LucideIcons.reply,
                      size: 14,
                      color: colores.indigoMarca,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        _editandoId != null
                            ? 'Editando comentario'
                            : 'Respondiendo a $_respondiendoNombre',
                        style: textTheme.labelMedium?.copyWith(
                          color: colores.indigoMarca,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                    IconButton(
                      tooltip: 'Cancelar',
                      visualDensity: VisualDensity.compact,
                      iconSize: 16,
                      color: colores.indigoMarca,
                      onPressed: _cancelarModo,
                      icon: const Icon(LucideIcons.x),
                    ),
                  ],
                ),
              ),
            ),
          if (sugerencias.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  spacing: 8,
                  children: <Widget>[
                    for (final m in sugerencias)
                      ActionChip(
                        avatar: const Icon(LucideIcons.atSign, size: 15),
                        label: Text(m.nombre),
                        onPressed: () => _seleccionarMencion(m),
                      ),
                  ],
                ),
              ),
            ),
          Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: <Widget>[
              Expanded(
                child: TextField(
                  controller: _nuevo,
                  minLines: 1,
                  maxLines: 5,
                  textCapitalization: TextCapitalization.sentences,
                  decoration: InputDecoration(
                    hintText: widget.miembros.isNotEmpty
                        ? 'Escribe un comentario (usa @ para mencionar)…'
                        : 'Escribe un comentario en Markdown…',
                  ),
                  onChanged: _actualizarMencion,
                ),
              ),
              const SizedBox(width: 8),
              SizedBox(
                width: TemaApp.altoBoton,
                height: TemaApp.altoBoton,
                child: ValueListenableBuilder<TextEditingValue>(
                  valueListenable: _nuevo,
                  builder: (_, valor, _) {
                    final deshabilitado =
                        _enviando || valor.text.trim().isEmpty;
                    return IconButton.filled(
                      style: IconButton.styleFrom(
                        backgroundColor: colores.indigoMarca,
                        foregroundColor: colores.sobreAcento,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(
                            TemaApp.radioControl,
                          ),
                        ),
                      ),
                      tooltip: _editandoId != null
                          ? 'Guardar comentario'
                          : 'Enviar comentario',
                      onPressed: deshabilitado ? null : _enviar,
                      icon: _enviando
                          ? SizedBox.square(
                              dimension: 18,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                color: colores.sobreAcento,
                              ),
                            )
                          : Icon(
                              _editandoId != null
                                  ? LucideIcons.check
                                  : LucideIcons.send,
                              size: 18,
                            ),
                    );
                  },
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _ItemComentario extends StatelessWidget {
  const _ItemComentario({
    required this.comentario,
    required this.propio,
    required this.onResponder,
    required this.onEditar,
    required this.onEliminar,
    this.esRespuesta = false,
  });

  final ComentarioTareaDto comentario;
  final bool propio;
  final bool esRespuesta;
  final VoidCallback onResponder;
  final VoidCallback onEditar;
  final VoidCallback onEliminar;

  String _fechaCorta(String iso) {
    final dt = DateTime.tryParse(iso)?.toLocal();
    if (dt == null) return '';
    final hh = dt.hour.toString().padLeft(2, '0');
    final mm = dt.minute.toString().padLeft(2, '0');
    return '${dt.day}/${dt.month} $hh:$mm';
  }

  @override
  Widget build(BuildContext context) {
    final colores = context.colores;
    final textTheme = Theme.of(context).textTheme;

    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        AvatarUsuario(
          nombre: comentario.autorNombre,
          avatarUrl: comentario.autorAvatarUrl,
          tamano: esRespuesta ? 26 : 32,
        ),
        const SizedBox(width: 10),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Row(
                children: <Widget>[
                  Expanded(
                    child: Text(
                      '${comentario.autorNombre} · ${_fechaCorta(comentario.createdAt)}${comentario.editadoEn != null ? ' (editado)' : ''}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: textTheme.bodySmall?.copyWith(
                        color: colores.tintaTenue,
                      ),
                    ),
                  ),
                  IconButton(
                    tooltip: 'Responder',
                    constraints: const BoxConstraints.tightFor(
                      width: 36,
                      height: 36,
                    ),
                    padding: EdgeInsets.zero,
                    iconSize: 16,
                    color: colores.tintaTenue,
                    onPressed: onResponder,
                    icon: const Icon(LucideIcons.reply),
                  ),
                  if (propio)
                    PopupMenuButton<String>(
                      padding: EdgeInsets.zero,
                      icon: Icon(
                        LucideIcons.ellipsisVertical,
                        size: 16,
                        color: colores.tintaTenue,
                      ),
                      onSelected: (accion) {
                        if (accion == 'editar') onEditar();
                        if (accion == 'eliminar') onEliminar();
                      },
                      itemBuilder: (_) => <PopupMenuEntry<String>>[
                        const PopupMenuItem<String>(
                          value: 'editar',
                          child: Text('Editar'),
                        ),
                        PopupMenuItem<String>(
                          value: 'eliminar',
                          child: Text(
                            'Eliminar',
                            style: TextStyle(color: colores.rosePeligro),
                          ),
                        ),
                      ],
                    ),
                ],
              ),
              const SizedBox(height: 2),
              ContenidoMarkdown(texto: comentario.contenido),
            ],
          ),
        ),
      ],
    );
  }
}
