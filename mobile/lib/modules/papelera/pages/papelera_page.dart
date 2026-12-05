import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/auth/sesion_store.dart';
import '../../../core/theme/colores_noche_indigo.dart';
import '../../../core/theme/tema_app.dart';
import '../../../core/widgets/avisos.dart';
import '../../../core/widgets/confirmar.dart';
import '../../../core/widgets/estados.dart';
import '../../../core/widgets/tarjeta_seccion.dart';
import '../api/papelera_api.dart';

/// `/papelera`: tareas, notas y recordatorios borrados con restaurar o borrado definitivo.
class PapeleraPage extends StatelessWidget {
  const PapeleraPage({
    super.key,
    required this.sesionStore,
    required this.papeleraApi,
    this.cargarAlIniciar = true,
  });

  final SesionStore sesionStore;
  final PapeleraApi papeleraApi;
  final bool cargarAlIniciar;

  @override
  Widget build(BuildContext context) {
    final tipos = <TipoPapelera>[
      if (sesionStore.puede('tareas:leer')) TipoPapelera.tareas,
      if (sesionStore.puede('notas:leer')) TipoPapelera.notas,
      if (sesionStore.puede('recordatorios:leer')) TipoPapelera.recordatorios,
    ];
    final pestanas = tipos.isEmpty ? TipoPapelera.values : tipos;

    Widget listaPara(TipoPapelera tipo) => _ListaPapelera(
      tipo: tipo,
      papeleraApi: papeleraApi,
      puedeGestionar: sesionStore.puede('${tipo.segmento}:eliminar'),
      cargarAlIniciar: cargarAlIniciar,
    );

    if (pestanas.length == 1) {
      final tipo = pestanas.first;
      return Scaffold(
        appBar: AppBar(title: Text('Papelera · ${tipo.titulo}')),
        body: SafeArea(child: listaPara(tipo)),
      );
    }

    return DefaultTabController(
      length: pestanas.length,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Papelera'),
          bottom: TabBar(
            tabs: <Tab>[for (final t in pestanas) Tab(text: t.titulo)],
          ),
        ),
        body: SafeArea(
          child: TabBarView(
            children: <Widget>[for (final t in pestanas) listaPara(t)],
          ),
        ),
      ),
    );
  }
}

class _ListaPapelera extends StatefulWidget {
  const _ListaPapelera({
    required this.tipo,
    required this.papeleraApi,
    required this.puedeGestionar,
    required this.cargarAlIniciar,
  });

  final TipoPapelera tipo;
  final PapeleraApi papeleraApi;
  final bool puedeGestionar;
  final bool cargarAlIniciar;

  @override
  State<_ListaPapelera> createState() => _ListaPapeleraState();
}

class _ListaPapeleraState extends State<_ListaPapelera>
    with AutomaticKeepAliveClientMixin {
  List<ElementoPapeleraDto> _datos = const <ElementoPapeleraDto>[];
  int _pagina = 1;
  int _totalPaginas = 1;
  bool _cargando = false;
  bool _cargandoMas = false;
  final Set<int> _procesandoIds = <int>{};
  String? _error;

  @override
  bool get wantKeepAlive => true;

  @override
  void initState() {
    super.initState();
    if (widget.cargarAlIniciar) _cargar();
  }

  Future<void> _cargar({int pagina = 1, bool anexar = false}) async {
    setState(() {
      if (anexar) {
        _cargandoMas = true;
      } else {
        _cargando = _datos.isEmpty;
        _error = null;
      }
    });
    try {
      final res = await widget.papeleraApi.obtener(widget.tipo, pagina: pagina);
      if (!mounted) return;
      setState(() {
        _datos = anexar
            ? <ElementoPapeleraDto>[..._datos, ...res.datos]
            : res.datos;
        _pagina = res.pagina;
        _totalPaginas = res.totalPaginas;
      });
    } catch (_) {
      if (mounted && !anexar) {
        setState(
          () => _error =
              'No se pudo cargar la papelera de ${widget.tipo.segmento}.',
        );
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

  Future<void> _restaurar(ElementoPapeleraDto elemento) async {
    if (_procesandoIds.contains(elemento.id)) return;
    setState(() => _procesandoIds.add(elemento.id));
    try {
      final ok = await ejecutarConAviso(
        context,
        () => widget.papeleraApi.restaurar(widget.tipo, elemento.id),
        error: 'No se pudo restaurar ${widget.tipo.conArticulo}.',
        exito: '«${elemento.titulo}» restaurad${widget.tipo.genero}.',
      );
      if (ok && mounted) {
        setState(
          () => _datos = _datos.where((e) => e.id != elemento.id).toList(),
        );
      }
    } finally {
      if (mounted) setState(() => _procesandoIds.remove(elemento.id));
    }
  }

  Future<void> _eliminarDefinitivo(ElementoPapeleraDto elemento) async {
    if (_procesandoIds.contains(elemento.id)) return;
    final confirmado = await confirmar(
      context,
      titulo: '¿Borrar ${widget.tipo.conArticulo} definitivamente?',
      mensaje:
          '«${elemento.titulo}» se borrará para siempre y no se podrá recuperar.',
      accion: 'Borrar definitivamente',
    );
    if (!confirmado || !mounted) return;
    setState(() => _procesandoIds.add(elemento.id));
    try {
      final ok = await ejecutarConAviso(
        context,
        () => widget.papeleraApi.eliminarDefinitivo(widget.tipo, elemento.id),
        error: 'No se pudo eliminar definitivamente.',
        exito: 'Eliminad${widget.tipo.genero} definitivamente.',
      );
      if (ok && mounted) {
        setState(
          () => _datos = _datos.where((e) => e.id != elemento.id).toList(),
        );
      }
    } finally {
      if (mounted) setState(() => _procesandoIds.remove(elemento.id));
    }
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final colores = context.colores;
    final textTheme = Theme.of(context).textTheme;
    final iconoTipo = switch (widget.tipo) {
      TipoPapelera.tareas => LucideIcons.squareCheck,
      TipoPapelera.notas => LucideIcons.fileText,
      TipoPapelera.recordatorios => LucideIcons.alarmClock,
    };

    if (_cargando) return const EstadoCargando();
    if (_error != null) {
      return EstadoError(mensaje: _error!, onReintentar: _cargar);
    }
    if (_datos.isEmpty) {
      return RefreshIndicator(
        onRefresh: _cargar,
        child: ListView(
          children: <Widget>[
            const SizedBox(height: 32),
            EstadoVacio(
              icono: LucideIcons.trash2,
              titulo: 'No hay ${widget.tipo.segmento} en la papelera',
              mensaje: 'Lo que elimines queda aquí 30 días antes de borrarse para siempre.',
            ),
          ],
        ),
      );
    }

    final tieneMas = _pagina < _totalPaginas;
    return RefreshIndicator(
      onRefresh: _cargar,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(0, 12, 0, 32),
        children: <Widget>[
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 14),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              decoration: BoxDecoration(
                color: colores.elevada,
                borderRadius: BorderRadius.circular(TemaApp.radioControl),
                border: Border.all(color: colores.borde),
              ),
              child: Row(
                children: <Widget>[
                  Icon(LucideIcons.clock, size: 16, color: colores.tintaTenue),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      'Se borran definitivamente a los 30 días.',
                      style: textTheme.bodySmall?.copyWith(
                        color: colores.tintaSuave,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
          TarjetaSeccion(
            divisorIndent: 62,
            children: <Widget>[
              for (final elemento in _datos)
                ListTile(
                  leading: IconoCaja(
                    icono: iconoTipo,
                    color: colores.tintaTenue,
                    fondo: colores.elevada,
                    dimension: 34,
                    tamanoIcono: 17,
                  ),
                  title: Text(
                    elemento.titulo,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                  trailing: widget.puedeGestionar
                      ? Row(
                          mainAxisSize: MainAxisSize.min,
                          children: <Widget>[
                            IconButton(
                              tooltip: 'Restaurar',
                              color: colores.indigoMarca,
                              onPressed: _procesandoIds.contains(elemento.id)
                                  ? null
                                  : () => _restaurar(elemento),
                              icon: const Icon(LucideIcons.rotateCcw, size: 19),
                            ),
                            IconButton(
                              tooltip: 'Borrar definitivamente',
                              color: colores.rosePeligro,
                              onPressed: _procesandoIds.contains(elemento.id)
                                  ? null
                                  : () => _eliminarDefinitivo(elemento),
                              icon: const Icon(LucideIcons.trash2, size: 19),
                            ),
                          ],
                        )
                      : null,
                ),
            ],
          ),
          if (tieneMas)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
              child: OutlinedButton(
                onPressed: _cargandoMas
                    ? null
                    : () => _cargar(pagina: _pagina + 1, anexar: true),
                child: Text(_cargandoMas ? 'Cargando…' : 'Cargar más'),
              ),
            ),
        ],
      ),
    );
  }
}
