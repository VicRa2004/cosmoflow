import 'package:flutter/material.dart';

import '../../../core/theme/colores_noche_indigo.dart';
import '../../../core/widgets/campo_fecha.dart';
import '../models/recordatorio_model.dart';

/// Repetición del recordatorio: tipo, intervalo, días de la semana y fin.
class SeccionRepeticion extends StatefulWidget {
  const SeccionRepeticion({super.key, required this.inicial, this.onCambio});

  final RecordatorioFormValores inicial;
  final VoidCallback? onCambio;

  @override
  State<SeccionRepeticion> createState() => SeccionRepeticionState();
}

class SeccionRepeticionState extends State<SeccionRepeticion> {
  late TipoRepeticion _tipo = widget.inicial.tipoRepeticion;
  late final Set<int> _dias = widget.inicial.diasSemana.toSet();
  late ModoFin _modoFin = widget.inicial.modoFin;
  late final _intervalo = TextEditingController(
    text: '${widget.inicial.intervalo}',
  );
  late final _fechaFin = TextEditingController(text: widget.inicial.fechaFin);
  late final _veces = TextEditingController(
    text: '${widget.inicial.maxRepeticiones}',
  );

  TipoRepeticion get tipo => _tipo;
  List<int> get dias => (_dias.toList()..sort());
  ModoFin get modoFin => _modoFin;
  int get intervalo => int.tryParse(_intervalo.text) ?? 0;
  String get fechaFin => _fechaFin.text;
  int get maxRepeticiones => int.tryParse(_veces.text) ?? 0;

  @override
  void dispose() {
    _intervalo.dispose();
    _fechaFin.dispose();
    _veces.dispose();
    super.dispose();
  }

  void _cambiar(VoidCallback f) {
    setState(f);
    widget.onCambio?.call();
  }

  String get _unidad => switch (_tipo) {
    TipoRepeticion.diaria => 'días',
    TipoRepeticion.semanal => 'semanas',
    TipoRepeticion.mensual => 'meses',
    _ => 'años',
  };

  @override
  Widget build(BuildContext context) {
    final repite = _tipo != TipoRepeticion.unaVez;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 16,
      children: <Widget>[
        DropdownButtonFormField<TipoRepeticion>(
          initialValue: _tipo,
          decoration: const InputDecoration(labelText: 'Repetición'),
          items: <DropdownMenuItem<TipoRepeticion>>[
            for (final t in TipoRepeticion.values)
              DropdownMenuItem(value: t, child: Text(t.etiqueta)),
          ],
          onChanged: (t) => _cambiar(() => _tipo = t ?? _tipo),
        ),
        if (repite)
          TextFormField(
            controller: _intervalo,
            keyboardType: TextInputType.number,
            decoration: InputDecoration(
              labelText: 'Cada cuántos',
              suffixText: _unidad,
            ),
            onChanged: (_) => widget.onCambio?.call(),
          ),
        if (_tipo == TipoRepeticion.semanal)
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: <Widget>[
              for (final d in diasSemanaCorto.entries)
                FilterChip(
                  label: Text(d.value),
                  selected: _dias.contains(d.key),
                  onSelected: (sel) => _cambiar(
                    () => sel ? _dias.add(d.key) : _dias.remove(d.key),
                  ),
                ),
            ],
          ),
        if (repite)
          DropdownButtonFormField<ModoFin>(
            initialValue: _modoFin,
            decoration: const InputDecoration(labelText: 'Termina'),
            items: const <DropdownMenuItem<ModoFin>>[
              DropdownMenuItem(value: ModoFin.nunca, child: Text('Nunca')),
              DropdownMenuItem(
                value: ModoFin.fecha,
                child: Text('En una fecha'),
              ),
              DropdownMenuItem(
                value: ModoFin.repeticiones,
                child: Text('Tras varias veces'),
              ),
            ],
            onChanged: (m) => _cambiar(() => _modoFin = m ?? _modoFin),
          ),
        if (repite && _modoFin == ModoFin.fecha)
          CampoFecha(etiqueta: 'Fecha de fin', controller: _fechaFin),
        if (repite && _modoFin == ModoFin.repeticiones)
          TextFormField(
            controller: _veces,
            keyboardType: TextInputType.number,
            decoration: const InputDecoration(
              labelText: 'Número de avisos',
              suffixText: 'veces',
            ),
            onChanged: (_) => widget.onCambio?.call(),
          ),
        if (!repite)
          Text(
            'Se avisa una sola vez, en la fecha y hora indicadas.',
            style: Theme.of(context).textTheme.bodySmall
                ?.copyWith(color: context.colores.tintaTenue),
          ),
      ],
    );
  }
}
