import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/theme/colores_noche_indigo.dart';
import '../../../core/widgets/campo_fecha.dart';
import '../../organizaciones/models/organizacion_models.dart';
import '../models/recordatorio_model.dart';
import 'seccion_repeticion.dart';

/// Campos del recordatorio (crear o editar). El ámbito solo se elige al crear.
class RecordatorioForm extends StatefulWidget {
  const RecordatorioForm({
    super.key,
    required this.inicial,
    this.zonaHoraria,
    this.organizaciones = const <OrganizacionDto>[],
    required this.cargarMiembros,
    this.onCambio,
  });

  final RecordatorioFormValores inicial;

  /// Al editar: la zona del recordatorio, solo informativa.
  final String? zonaHoraria;
  final List<OrganizacionDto> organizaciones;
  final Future<List<MiembroDto>> Function(int organizacionId) cargarMiembros;
  final VoidCallback? onCambio;

  @override
  State<RecordatorioForm> createState() => RecordatorioFormState();
}

class RecordatorioFormState extends State<RecordatorioForm> {
  final _formKey = GlobalKey<FormState>();
  final _repeticion = GlobalKey<SeccionRepeticionState>();
  late final _titulo = TextEditingController(text: widget.inicial.titulo);
  late final _descripcion = TextEditingController(
    text: widget.inicial.descripcion,
  );
  late final _fecha = TextEditingController(text: widget.inicial.fechaInicio);
  late final _hora = TextEditingController(text: widget.inicial.horaLocal);
  late int? _orgId = widget.inicial.organizacionId;
  late bool _paraTodos = widget.inicial.paraTodos;
  late final Set<int> _destinatarios = widget.inicial.destinatarioIds.toSet();
  Future<List<MiembroDto>>? _miembros;

  bool get _editando => widget.zonaHoraria != null;

  @override
  void initState() {
    super.initState();
    if (_orgId != null) _miembros = widget.cargarMiembros(_orgId!);
  }

  @override
  void dispose() {
    _titulo.dispose();
    _descripcion.dispose();
    _fecha.dispose();
    _hora.dispose();
    super.dispose();
  }

  /// Valores si los campos obligatorios están bien; las reglas cruzadas las
  /// comprueba quien guarda con [RecordatorioFormValores.validar].
  RecordatorioFormValores? validar() {
    final rep = _repeticion.currentState;
    if (!(_formKey.currentState?.validate() ?? false) || rep == null) {
      return null;
    }
    return RecordatorioFormValores(
      titulo: _titulo.text,
      descripcion: _descripcion.text,
      organizacionId: _orgId,
      paraTodos: _paraTodos,
      destinatarioIds: _destinatarios.toList(growable: false),
      fechaInicio: _fecha.text,
      horaLocal: _hora.text,
      tipoRepeticion: rep.tipo,
      intervalo: rep.intervalo,
      diasSemana: rep.dias,
      modoFin: rep.modoFin,
      fechaFin: rep.fechaFin,
      maxRepeticiones: rep.maxRepeticiones,
    );
  }

  void _cambiar(VoidCallback f) {
    setState(f);
    widget.onCambio?.call();
  }

  Future<void> _elegirHora() async {
    final partes = _hora.text.split(':');
    final elegida = await showTimePicker(
      context: context,
      initialTime: TimeOfDay(
        hour: int.tryParse(partes.first) ?? 9,
        minute: int.tryParse(partes.last) ?? 0,
      ),
    );
    if (elegida == null) return;
    String dos(int n) => n.toString().padLeft(2, '0');
    _cambiar(() => _hora.text = '${dos(elegida.hour)}:${dos(elegida.minute)}');
  }

  @override
  Widget build(BuildContext context) {
    final colores = context.colores;
    String? obligatorio(String? v) =>
        (v == null || v.trim().isEmpty) ? 'Obligatorio' : null;

    return Form(
      key: _formKey,
      onChanged: widget.onCambio,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 36),
        children: <Widget>[
          TextFormField(
            controller: _titulo,
            autofocus: widget.inicial.titulo.isEmpty,
            maxLength: 255,
            textCapitalization: TextCapitalization.sentences,
            decoration: const InputDecoration(
              labelText: 'Título',
              hintText: 'Ej.: Pagar internet, renovar dominio',
            ),
            validator: obligatorio,
          ),
          const SizedBox(height: 8),
          TextFormField(
            controller: _descripcion,
            maxLength: 5000,
            minLines: 2,
            maxLines: 5,
            textCapitalization: TextCapitalization.sentences,
            decoration: const InputDecoration(
              labelText: 'Descripción (opcional)',
            ),
          ),
          const SizedBox(height: 8),
          if (!_editando)
            DropdownButtonFormField<int?>(
              initialValue: _orgId,
              decoration: const InputDecoration(labelText: 'Ámbito'),
              items: <DropdownMenuItem<int?>>[
                const DropdownMenuItem<int?>(
                  child: Text('Personal (solo para mí)'),
                ),
                for (final o in widget.organizaciones)
                  DropdownMenuItem<int?>(value: o.id, child: Text(o.nombre)),
              ],
              onChanged: (id) => _cambiar(() {
                _orgId = id;
                _destinatarios.clear();
                _miembros = id == null ? null : widget.cargarMiembros(id);
              }),
            ),
          if (_orgId != null) ...<Widget>[
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Enviar a toda la organización'),
              value: _paraTodos,
              onChanged: (v) => _cambiar(() => _paraTodos = v),
            ),
            if (!_paraTodos)
              FutureBuilder<List<MiembroDto>>(
                future: _miembros,
                builder: (context, snap) {
                  if (snap.hasError) {
                    return const Text('No se pudieron cargar los miembros.');
                  }
                  if (!snap.hasData) return const LinearProgressIndicator();
                  return Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: <Widget>[
                      for (final m in snap.data!)
                        FilterChip(
                          label: Text(m.nombre),
                          selected: _destinatarios.contains(m.usuarioId),
                          onSelected: (sel) => _cambiar(
                            () => sel
                                ? _destinatarios.add(m.usuarioId)
                                : _destinatarios.remove(m.usuarioId),
                          ),
                        ),
                    ],
                  );
                },
              ),
          ],
          const SizedBox(height: 16),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            spacing: 12,
            children: <Widget>[
              Expanded(
                child: CampoFecha(
                  etiqueta: 'Fecha',
                  controller: _fecha,
                  validator: obligatorio,
                ),
              ),
              Expanded(
                child: TextFormField(
                  controller: _hora,
                  readOnly: true,
                  onTap: _elegirHora,
                  validator: obligatorio,
                  decoration: const InputDecoration(
                    labelText: 'Hora',
                    prefixIcon: Icon(LucideIcons.clock, size: 18),
                  ),
                ),
              ),
            ],
          ),
          if (widget.zonaHoraria case final zona?) ...<Widget>[
            const SizedBox(height: 6),
            Text(
              'Zona horaria: $zona',
              style: Theme.of(context).textTheme.bodySmall
                  ?.copyWith(color: colores.tintaTenue),
            ),
          ],
          const SizedBox(height: 16),
          SeccionRepeticion(
            key: _repeticion,
            inicial: widget.inicial,
            onCambio: widget.onCambio,
          ),
        ],
      ),
    );
  }
}
