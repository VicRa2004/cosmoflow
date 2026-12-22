import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/theme/colores_noche_indigo.dart';
import '../../../core/theme/tema_app.dart';
import '../../../core/widgets/estados.dart';
import '../../../core/widgets/tarjeta_seccion.dart';
import '../models/tarea_model.dart';
import 'tarea_fila.dart';

const diasSemana = <String>['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const _meses = <String>[
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

/// AAAA-MM-DD de una fecha local.
String diaLocal(DateTime f) =>
    '${f.year.toString().padLeft(4, '0')}-${f.month.toString().padLeft(2, '0')}-${f.day.toString().padLeft(2, '0')}';

/// Días de la cuadrícula de un mes: semanas completas de lunes a domingo.
List<DateTime> diasDelMes(int anio, int mes) {
  final antes = DateTime(anio, mes).weekday - 1;
  final diasMes = DateTime(anio, mes + 1, 0).day;
  final total = ((antes + diasMes) / 7).ceil() * 7;
  return List<DateTime>.generate(
    total,
    (i) => DateTime(anio, mes, 1 - antes + i),
  );
}

String tituloMes(DateTime mes) => '${_meses[mes.month - 1]} ${mes.year}';

/// «Hoy» o «7 de noviembre» de un día AAAA-MM-DD.
String etiquetaDia(String iso, String hoy) {
  if (iso == hoy) return 'Hoy';
  final partes = iso.split('-');
  if (partes.length != 3) return iso;
  final mes = int.tryParse(partes[1]);
  final dia = int.tryParse(partes[2]);
  if (mes == null || dia == null || mes < 1 || mes > 12) return iso;
  return '$dia de ${_meses[mes - 1].toLowerCase()}';
}

/// Tareas abiertas por su día de vencimiento (o de inicio si no vencen).
Map<String, List<TareaDto>> agruparPorDia(Iterable<TareaDto> tareas) {
  final porDia = <String, List<TareaDto>>{};
  for (final t in tareas) {
    final dia = t.fechaVencimiento ?? t.fechaInicio;
    if (dia == null || !t.estado.isAbierta) continue;
    (porDia[dia] ??= <TareaDto>[]).add(t);
  }
  return porDia;
}

/// Vista «Calendario» de una lista de tareas ya cargada: mes y tareas del día.
class CalendarioTareas extends StatefulWidget {
  const CalendarioTareas({
    super.key,
    required this.tareas,
    required this.onAbrir,
  });

  final List<TareaDto> tareas;
  final ValueChanged<TareaDto> onAbrir;

  @override
  State<CalendarioTareas> createState() => _CalendarioTareasState();
}

class _CalendarioTareasState extends State<CalendarioTareas> {
  String _seleccionado = diaLocal(DateTime.now());
  late DateTime _mes = DateTime(DateTime.now().year, DateTime.now().month);

  void _mover(int meses) =>
      setState(() => _mes = DateTime(_mes.year, _mes.month + meses));

  @override
  Widget build(BuildContext context) {
    final porDia = agruparPorDia(widget.tareas);
    final tareasDia = porDia[_seleccionado] ?? const <TareaDto>[];
    final hoy = diaLocal(DateTime.now());

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Padding(
          padding: const EdgeInsets.only(left: 20, right: 8),
          child: Row(
            children: <Widget>[
              Expanded(
                child: Text(
                  tituloMes(_mes),
                  style: Theme.of(context).textTheme.titleMedium,
                ),
              ),
              IconButton(
                tooltip: 'Mes anterior',
                icon: const Icon(LucideIcons.chevronLeft),
                onPressed: () => _mover(-1),
              ),
              IconButton(
                tooltip: 'Mes siguiente',
                icon: const Icon(LucideIcons.chevronRight),
                onPressed: () => _mover(1),
              ),
            ],
          ),
        ),
        CuadriculaMes(
          mes: _mes,
          seleccionado: _seleccionado,
          porDia: porDia,
          onSeleccionar: (dia) => setState(() => _seleccionado = dia),
        ),
        const SizedBox(height: 20),
        if (tareasDia.isEmpty)
          const EstadoVacio(
            icono: LucideIcons.calendarCheck,
            titulo: 'Día libre',
            mensaje: 'No hay tareas abiertas para este día.',
          )
        else
          TarjetaSeccion(
            titulo: etiquetaDia(_seleccionado, hoy),
            contador: tareasDia.length,
            divisorIndent: 56,
            children: <Widget>[
              for (final t in tareasDia)
                TareaFila(
                  tarea: t,
                  mostrarEstado: false,
                  onTap: () => widget.onAbrir(t),
                ),
            ],
          ),
      ],
    );
  }
}

/// Días de un mes con un punto en los que tienen tareas.
class CuadriculaMes extends StatelessWidget {
  const CuadriculaMes({
    super.key,
    required this.mes,
    required this.seleccionado,
    required this.porDia,
    required this.onSeleccionar,
  });

  final DateTime mes;
  final String seleccionado;
  final Map<String, List<TareaDto>> porDia;
  final ValueChanged<String> onSeleccionar;

  @override
  Widget build(BuildContext context) {
    final colores = context.colores;
    final textTheme = Theme.of(context).textTheme;
    final hoy = diaLocal(DateTime.now());

    return TarjetaSeccion(
      mostrarDivisores: false,
      paddingInterno: const EdgeInsets.fromLTRB(8, 12, 8, 12),
      children: <Widget>[
        GridView.count(
          crossAxisCount: 7,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          children: <Widget>[
            for (final d in diasSemana)
              Center(
                child: Text(
                  d,
                  style: textTheme.labelSmall?.copyWith(
                    color: colores.tintaTenue,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            for (final fecha in diasDelMes(mes.year, mes.month))
              _Dia(
                fecha: fecha,
                delMes: fecha.month == mes.month,
                esHoy: diaLocal(fecha) == hoy,
                seleccionado: diaLocal(fecha) == seleccionado,
                tareas: porDia[diaLocal(fecha)]?.length ?? 0,
                vencidas: diaLocal(fecha).compareTo(hoy) < 0,
                onTap: () => onSeleccionar(diaLocal(fecha)),
              ),
          ],
        ),
      ],
    );
  }
}

class _Dia extends StatelessWidget {
  const _Dia({
    required this.fecha,
    required this.delMes,
    required this.esHoy,
    required this.seleccionado,
    required this.tareas,
    required this.vencidas,
    required this.onTap,
  });

  final DateTime fecha;
  final bool delMes;
  final bool esHoy;
  final bool seleccionado;
  final int tareas;
  final bool vencidas;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final colores = context.colores;
    final textTheme = Theme.of(context).textTheme;
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(TemaApp.radioControl),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: <Widget>[
          Container(
            width: 32,
            height: 32,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(TemaApp.radioChip),
              color: esHoy
                  ? colores.indigoMarca
                  : seleccionado
                  ? colores.indigoSuave
                  : null,
              border: seleccionado && !esHoy
                  ? Border.all(
                      color: colores.indigoMarca.withValues(alpha: 0.45),
                    )
                  : null,
            ),
            child: Text(
              '${fecha.day}',
              style: textTheme.labelMedium?.copyWith(
                fontWeight: esHoy || seleccionado
                    ? FontWeight.w600
                    : FontWeight.w500,
                color: esHoy
                    ? colores.sobreAcento
                    : seleccionado
                    ? colores.indigoMarca
                    : delMes
                    ? colores.tinta
                    : colores.tintaTenue.withValues(alpha: 0.5),
              ),
            ),
          ),
          const SizedBox(height: 3),
          SizedBox(
            width: 5,
            height: 5,
            child: tareas == 0
                ? null
                : DecoratedBox(
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: vencidas
                          ? colores.rosePeligro
                          : colores.indigoMarca,
                    ),
                  ),
          ),
        ],
      ),
    );
  }
}
