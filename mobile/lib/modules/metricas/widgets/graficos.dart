import 'package:flutter/material.dart';

import '../../../core/theme/colores_noche_indigo.dart';
import '../../../core/theme/tema_app.dart';
import '../../tareas/widgets/calendario_tareas.dart' show diaLocal, diasSemana;
import '../models/metricas_model.dart';

/// «7/12» de un día AAAA-MM-DD.
String _diaCorto(String dia) {
  final f = DateTime.parse(dia);
  return '${f.day}/${f.month}';
}

/// Número destacado con su etiqueta; `alerta` lo marca en rojo.
class Cifra extends StatelessWidget {
  const Cifra({
    super.key,
    required this.valor,
    required this.etiqueta,
    this.detalle,
    this.alerta = false,
  });

  final String valor;
  final String etiqueta;
  final String? detalle;
  final bool alerta;

  @override
  Widget build(BuildContext context) {
    final colores = context.colores;
    final textTheme = Theme.of(context).textTheme;
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: colores.superficie,
        borderRadius: BorderRadius.circular(TemaApp.radioControl),
        border: Border.all(color: colores.borde),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Text(
            valor,
            style: textTheme.titleLarge?.copyWith(
              color: alerta ? colores.rosePeligro : colores.tinta,
              fontWeight: FontWeight.w600,
            ),
          ),
          const SizedBox(height: 2),
          Text(etiqueta, style: textTheme.bodySmall),
          if (detalle != null)
            Text(
              detalle!,
              style: textTheme.bodySmall?.copyWith(color: colores.tintaTenue),
            ),
        ],
      ),
    );
  }
}

/// Cifras en filas de [porFila], todas del mismo ancho y alto.
class FilaCifras extends StatelessWidget {
  const FilaCifras({super.key, required this.cifras, this.porFila = 2});

  final List<Cifra> cifras;
  final int porFila;

  @override
  Widget build(BuildContext context) => Column(
    spacing: 8,
    children: <Widget>[
      for (var i = 0; i < cifras.length; i += porFila)
        IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 8,
            children: <Widget>[
              for (final c in cifras.skip(i).take(porFila)) Expanded(child: c),
            ],
          ),
        ),
    ],
  );
}

/// Completadas por semana: una barra por semana con su valor encima si cabe.
class BarrasSemana extends StatelessWidget {
  const BarrasSemana({super.key, required this.cuentas, required this.rango});

  final Map<String, int> cuentas;
  final RangoDias rango;

  @override
  Widget build(BuildContext context) {
    final colores = context.colores;
    final estilo = Theme.of(context).textTheme.labelSmall
        ?.copyWith(color: colores.tintaTenue);
    final semanas = semanasDe(rango);
    final max = semanas
        .map((s) => cuentas[s] ?? 0)
        .fold(1, (a, b) => a > b ? a : b);
    final conValor = semanas.length <= 14;

    return Column(
      children: <Widget>[
        SizedBox(
          height: 120,
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            spacing: semanas.length > 30 ? 1 : 3,
            children: <Widget>[
              for (final semana in semanas)
                Expanded(
                  child: Tooltip(
                    triggerMode: TooltipTriggerMode.tap,
                    message:
                        'Semana del ${_diaCorto(semana)}: ${cuentas[semana] ?? 0} completadas',
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.end,
                      children: <Widget>[
                        if (conValor && (cuentas[semana] ?? 0) > 0)
                          ExcludeSemantics(
                            child: FittedBox(
                              child: Text('${cuentas[semana]}', style: estilo),
                            ),
                          ),
                        Container(
                          height: 90 * (cuentas[semana] ?? 0) / max,
                          decoration: BoxDecoration(
                            color: colores.indigoMarca,
                            borderRadius: const BorderRadius.vertical(
                              top: Radius.circular(3),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
            ],
          ),
        ),
        const Divider(height: 1),
        const SizedBox(height: 4),
        ExcludeSemantics(
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: <Widget>[
              Text(_diaCorto(semanas.first), style: estilo),
              Text(_diaCorto(semanas[semanas.length ~/ 2]), style: estilo),
              Text(_diaCorto(semanas.last), style: estilo),
            ],
          ),
        ),
      ],
    );
  }
}

typedef FilaBarra = ({String etiqueta, int valor, String? extra});

/// Barras horizontales ordenadas de mayor a menor.
class BarrasHorizontales extends StatelessWidget {
  const BarrasHorizontales({super.key, required this.filas});

  final List<FilaBarra> filas;

  @override
  Widget build(BuildContext context) {
    final textTheme = Theme.of(context).textTheme;
    if (filas.isEmpty) {
      return Text('Nada completado en el periodo.', style: textTheme.bodySmall);
    }
    final orden = <FilaBarra>[...filas]
      ..sort((a, b) => b.valor.compareTo(a.valor));
    final max = orden.first.valor < 1 ? 1 : orden.first.valor;
    return Column(
      spacing: 12,
      children: <Widget>[
        for (final f in orden)
          Column(
            spacing: 6,
            children: <Widget>[
              Row(
                spacing: 8,
                children: <Widget>[
                  Expanded(
                    child: Text(
                      f.etiqueta,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: textTheme.bodyMedium,
                    ),
                  ),
                  Text(
                    f.extra == null ? '${f.valor}' : '${f.valor} · ${f.extra}',
                    style: textTheme.bodySmall,
                  ),
                ],
              ),
              BarraProgreso(valor: f.valor / max),
            ],
          ),
      ],
    );
  }
}

/// Barra fina de avance (0–1).
class BarraProgreso extends StatelessWidget {
  const BarraProgreso({super.key, required this.valor, this.color});

  final double valor;
  final Color? color;

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: LinearProgressIndicator(
      value: valor,
      minHeight: 6,
      borderRadius: BorderRadius.circular(TemaApp.radioCompleto),
      backgroundColor: context.colores.elevada,
      color: color ?? context.colores.indigoMarca,
    ),
  );
}

/// Completadas por día: columnas = semanas, filas = lunes a domingo.
class MapaActividad extends StatelessWidget {
  const MapaActividad({super.key, required this.cuentas, required this.rango});

  final Map<String, int> cuentas;
  final RangoDias rango;

  @override
  Widget build(BuildContext context) {
    final colores = context.colores;
    final estilo = Theme.of(context).textTheme.labelSmall
        ?.copyWith(color: colores.tintaTenue);
    Color color(int n) => n == 0
        ? colores.elevada
        : colores.indigoMarca.withValues(
            alpha: n == 1
                ? 0.3
                : n <= 3
                ? 0.55
                : n <= 6
                ? 0.8
                : 1,
          );
    Widget celda(Color? fondo) => Container(
      width: 14,
      height: 14,
      decoration: BoxDecoration(
        color: fondo,
        borderRadius: BorderRadius.circular(3),
      ),
    );
    final conActividad = cuentas.values.where((n) => n > 0).length;

    return Semantics(
      label: '$conActividad días con tareas completadas en el periodo',
      excludeSemantics: true,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 8,
        children: <Widget>[
          Row(
            spacing: 6,
            children: <Widget>[
              Column(
                spacing: 3,
                children: <Widget>[
                  for (final d in diasSemana)
                    SizedBox(
                      width: 14,
                      height: 14,
                      child: FittedBox(child: Text(d, style: estilo)),
                    ),
                ],
              ),
              Expanded(
                // Al revés: lo primero que se ve es lo más reciente.
                child: SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  reverse: true,
                  child: Row(
                    spacing: 3,
                    children: <Widget>[
                      for (final semana in semanasDe(rango))
                        Column(
                          spacing: 3,
                          children: <Widget>[
                            for (var i = 0; i < 7; i++)
                              celda(_colorDia(semana, i, color)),
                          ],
                        ),
                    ],
                  ),
                ),
              ),
            ],
          ),
          Row(
            spacing: 4,
            children: <Widget>[
              Text('Menos', style: estilo),
              for (final n in const <int>[0, 1, 3, 6, 7]) celda(color(n)),
              Text('Más', style: estilo),
            ],
          ),
        ],
      ),
    );
  }

  Color? _colorDia(String lunes, int i, Color Function(int) color) {
    final f = DateTime.parse(lunes);
    final dia = diaLocal(DateTime(f.year, f.month, f.day + i));
    final fuera =
        dia.compareTo(rango.desde) < 0 || dia.compareTo(rango.hasta) > 0;
    return fuera ? null : color(cuentas[dia] ?? 0);
  }
}
