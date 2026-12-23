import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/theme/colores_noche_indigo.dart';
import '../../../core/theme/tema_app.dart';
import '../../../core/widgets/filtro_desplegable.dart';
import '../../tareas/models/tarea_model.dart';
import '../models/filtros_pendientes.dart';

/// Barra de filtros combinables para Pendientes: 3 principales en línea y
/// los secundarios («Proyecto o equipo», «Estado», «Tag») en «Más filtros».
class BarraFiltrosPendientes extends StatelessWidget {
  const BarraFiltrosPendientes({
    super.key,
    required this.filtros,
    required this.opcionesDestino,
    required this.opcionesTags,
    required this.onCambio,
    required this.onLimpiar,
  });

  final FiltrosPendientes filtros;
  final Map<String, String> opcionesDestino;
  final Map<int, String> opcionesTags;
  final ValueChanged<FiltrosPendientes> onCambio;
  final VoidCallback onLimpiar;

  Map<String, String> _destinosVisibles(FiltrosPendientes f) {
    if (f.tipo == TipoDestinoPendientes.personal) {
      return const <String, String>{};
    }
    if (f.tipo == null) return opcionesDestino;
    final prefijo = switch (f.tipo!) {
      TipoDestinoPendientes.organizacion => 'o:',
      TipoDestinoPendientes.equipo => 'e:',
      TipoDestinoPendientes.proyecto => 'p:',
      TipoDestinoPendientes.personal => '',
    };
    return Map<String, String>.fromEntries(
      opcionesDestino.entries.where((e) => e.key.startsWith(prefijo)),
    );
  }

  int get _cantidadSecundarios {
    var total = 0;
    if (filtros.destino != null && filtros.destino!.isNotEmpty) total += 1;
    if (filtros.estado != null) total += 1;
    if (filtros.tagId != null) total += 1;
    return total;
  }

  Future<void> _cambiarVencimiento(
    BuildContext context,
    PresetVencimientoPendientes? preset,
  ) async {
    if (preset != PresetVencimientoPendientes.rango) {
      onCambio(filtros.conVencimiento(preset));
      return;
    }
    final ahora = DateTime.now();
    final inicioInicial =
        DateTime.tryParse(filtros.venceDesde ?? '') ??
        DateTime(ahora.year, ahora.month, ahora.day);
    final finInicial =
        DateTime.tryParse(filtros.venceHasta ?? '') ??
        inicioInicial.add(const Duration(days: 7));
    final rango = await showDateRangePicker(
      context: context,
      firstDate: DateTime(ahora.year - 5),
      lastDate: DateTime(ahora.year + 5),
      initialDateRange: DateTimeRange(
        start: inicioInicial,
        end: finInicial.isBefore(inicioInicial) ? inicioInicial : finInicial,
      ),
      helpText: 'Rango de vencimiento',
      saveText: 'Aplicar',
    );
    if (rango == null) return;
    onCambio(
      filtros.conVencimiento(
        PresetVencimientoPendientes.rango,
        desde: FiltrosPendientes.diaLocal(rango.start),
        hasta: FiltrosPendientes.diaLocal(rango.end),
      ),
    );
  }

  Future<void> _abrirMasFiltros(BuildContext context) async {
    var actual = filtros;
    await showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      useSafeArea: true,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) {
          final colores = ctx.colores;
          final textTheme = Theme.of(ctx).textTheme;
          final destinos = _destinosVisibles(actual);

          void actualizar(FiltrosPendientes nuevo) {
            setModalState(() => actual = nuevo);
            onCambio(nuevo);
          }

          Widget campo(String etiqueta, Widget selector) => Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            spacing: 6,
            children: <Widget>[
              Text(
                etiqueta,
                style: textTheme.labelMedium?.copyWith(
                  color: colores.tintaSuave,
                ),
              ),
              SizedBox(width: double.infinity, child: selector),
            ],
          );

          return Padding(
            padding: const EdgeInsets.fromLTRB(
              TemaApp.margenPantalla,
              0,
              TemaApp.margenPantalla,
              24,
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 14,
              children: <Widget>[
                Row(
                  children: <Widget>[
                    Expanded(
                      child: Text('Más filtros', style: textTheme.titleLarge),
                    ),
                    TextButton(
                      onPressed: () => Navigator.of(ctx).pop(),
                      child: const Text('Listo'),
                    ),
                  ],
                ),
                if (destinos.isNotEmpty)
                  campo(
                    'Proyecto o equipo',
                    FiltroDesplegable<String>(
                      titulo: 'Proyecto o equipo',
                      textoTodos: 'Cualquier equipo o proyecto',
                      icono: LucideIcons.folderKanban,
                      opciones: destinos,
                      valor: actual.destino,
                      onChanged: (v) => actualizar(actual.conDestino(v)),
                    ),
                  ),
                campo(
                  'Estado',
                  FiltroDesplegable<EstadoTarea>(
                    titulo: 'Estado',
                    textoTodos: 'Todos los estados',
                    icono: LucideIcons.circleDot,
                    opciones: <EstadoTarea, String>{
                      EstadoTarea.pendiente: EstadoTarea.pendiente.etiqueta,
                      EstadoTarea.enProgreso: EstadoTarea.enProgreso.etiqueta,
                    },
                    valor: actual.estado,
                    onChanged: (v) => actualizar(actual.conEstado(v)),
                  ),
                ),
                campo(
                  'Tag',
                  FiltroDesplegable<int>(
                    titulo: 'Tag',
                    textoTodos: 'Todos los tags',
                    icono: LucideIcons.tag,
                    opciones: opcionesTags,
                    valor: actual.tagId,
                    onChanged: (v) => actualizar(actual.conTag(v)),
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final colores = context.colores;
    final secundarios = _cantidadSecundarios;
    final etiquetaRango =
        filtros.vencimiento == PresetVencimientoPendientes.rango &&
            filtros.venceDesde != null &&
            filtros.venceHasta != null
        ? '${filtros.venceDesde} → ${filtros.venceHasta}'
        : PresetVencimientoPendientes.rango.etiqueta;
    final etiquetaMas = secundarios > 0
        ? 'Más filtros ($secundarios)'
        : 'Más filtros';

    return BarraFiltros(
      children: <Widget>[
        if (filtros.hayFiltrosActivos)
          Semantics(
            button: true,
            label: 'Limpiar filtros (${filtros.cantidadActivos})',
            excludeSemantics: true,
            child: Material(
              color: colores.elevada,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(TemaApp.radioChip),
                side: BorderSide(color: colores.bordeFuerte),
              ),
              clipBehavior: Clip.antiAlias,
              child: InkWell(
                onTap: onLimpiar,
                child: ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: 36),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 12),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      spacing: 6,
                      children: <Widget>[
                        Icon(
                          LucideIcons.x,
                          size: 15,
                          color: colores.tintaSuave,
                        ),
                        Text(
                          'Limpiar (${filtros.cantidadActivos})',
                          style: Theme.of(context).textTheme.labelLarge
                              ?.copyWith(color: colores.tinta),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        FiltroDesplegable<PresetVencimientoPendientes>(
          titulo: 'Vencimiento',
          textoTodos: 'Todas las fechas',
          icono: LucideIcons.calendar,
          opciones: <PresetVencimientoPendientes, String>{
            PresetVencimientoPendientes.vencidas:
                PresetVencimientoPendientes.vencidas.etiqueta,
            PresetVencimientoPendientes.hoy:
                PresetVencimientoPendientes.hoy.etiqueta,
            PresetVencimientoPendientes.semana:
                PresetVencimientoPendientes.semana.etiqueta,
            PresetVencimientoPendientes.rango: etiquetaRango,
            PresetVencimientoPendientes.sinFecha:
                PresetVencimientoPendientes.sinFecha.etiqueta,
          },
          valor: filtros.vencimiento,
          onChanged: (v) => _cambiarVencimiento(context, v),
        ),
        FiltroDesplegable<TipoDestinoPendientes>(
          titulo: 'Tipo',
          textoTodos: 'Todos los tipos',
          icono: LucideIcons.layers,
          opciones: <TipoDestinoPendientes, String>{
            for (final t in TipoDestinoPendientes.values) t: t.etiqueta,
          },
          valor: filtros.tipo,
          onChanged: (v) => onCambio(filtros.conTipo(v)),
        ),
        FiltroDesplegable<PrioridadTarea>(
          titulo: 'Prioridad',
          textoTodos: 'Todas las prioridades',
          icono: LucideIcons.flag,
          opciones: <PrioridadTarea, String>{
            PrioridadTarea.alta: PrioridadTarea.alta.etiqueta,
            PrioridadTarea.media: PrioridadTarea.media.etiqueta,
            PrioridadTarea.baja: PrioridadTarea.baja.etiqueta,
          },
          valor: filtros.prioridad,
          onChanged: (v) => onCambio(filtros.conPrioridad(v)),
        ),
        Semantics(
          button: true,
          label: etiquetaMas,
          excludeSemantics: true,
          child: Material(
            color: secundarios > 0 ? colores.indigoSuave : colores.superficie,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(TemaApp.radioChip),
              side: BorderSide(
                color: secundarios > 0
                    ? colores.indigoMarca.withValues(alpha: 0.35)
                    : colores.borde,
              ),
            ),
            clipBehavior: Clip.antiAlias,
            child: InkWell(
              onTap: () => _abrirMasFiltros(context),
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 36),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    spacing: 6,
                    children: <Widget>[
                      Icon(
                        LucideIcons.slidersHorizontal,
                        size: 15,
                        color: secundarios > 0
                            ? colores.indigoMarca
                            : colores.tintaSuave,
                      ),
                      Text(
                        etiquetaMas,
                        style: Theme.of(context).textTheme.labelLarge?.copyWith(
                          color: secundarios > 0
                              ? colores.indigoMarca
                              : colores.tinta,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}
