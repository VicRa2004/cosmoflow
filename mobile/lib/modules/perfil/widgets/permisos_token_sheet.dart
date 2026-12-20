import 'package:flutter/material.dart';

import '../../../core/theme/colores_noche_indigo.dart';
import '../../../core/widgets/avisos.dart';
import '../api/perfil_api.dart';
import '../models/perfil_models.dart';

/// Bottom sheet para limitar los permisos (alcances) de un token personal o
/// conexión MCP por área (`tareas`, `notas`, `recordatorios`, `notificaciones`, `organizaciones`).
class PermisosTokenSheet extends StatefulWidget {
  const PermisosTokenSheet({
    super.key,
    required this.token,
    required this.perfilApi,
  });

  final TokenPersonalDto token;
  final PerfilApi perfilApi;

  @override
  State<PermisosTokenSheet> createState() => _PermisosTokenSheetState();
}

class _PermisosTokenSheetState extends State<PermisosTokenSheet> {
  late bool _completo = widget.token.esAccesoCompleto;
  late final Map<String, String> _niveles = <String, String>{
    for (final area in AreaAlcanceToken.todas)
      area.clave: widget.token.nivelDe(area.clave),
  };
  bool _guardando = false;

  List<String> get _alcancesSeleccionados => <String>[
    for (final area in AreaAlcanceToken.todas)
      if ((_niveles[area.clave] ?? '').isNotEmpty)
        '${area.clave}:${_niveles[area.clave]}',
  ];

  bool get _sinPermisos => !_completo && _alcancesSeleccionados.isEmpty;

  Future<void> _guardar() async {
    if (_sinPermisos || _guardando) return;
    setState(() => _guardando = true);
    try {
      final ok = await ejecutarConAviso(
        context,
        () => widget.perfilApi.actualizarAlcancesToken(
          widget.token.id,
          _completo ? null : _alcancesSeleccionados,
        ),
        error: 'No se pudieron guardar los permisos.',
        exito: 'Permisos guardados.',
      );
      if (ok && mounted) Navigator.of(context).pop(true);
    } finally {
      if (mounted) setState(() => _guardando = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final colores = context.colores;
    final textTheme = Theme.of(context).textTheme;

    return SafeArea(
      top: false,
      child: Padding(
        padding: EdgeInsets.only(
          bottom: MediaQuery.viewInsetsOf(context).bottom,
        ),
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Text(
                'Permisos · ${widget.token.nombre}',
                style: textTheme.titleMedium,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
              const SizedBox(height: 4),
              Text(
                'Nunca dan más de lo que tu cuenta puede hacer. El cambio se aplica en la siguiente petición.',
                style: textTheme.bodySmall?.copyWith(color: colores.tintaTenue),
              ),
              const SizedBox(height: 12),
              SwitchListTile.adaptive(
                contentPadding: EdgeInsets.zero,
                title: const Text('Acceso completo'),
                subtitle: const Text('Los mismos permisos que tu cuenta'),
                value: _completo,
                onChanged: _guardando
                    ? null
                    : (valor) => setState(() => _completo = valor),
              ),
              if (!_completo) ...<Widget>[
                const SizedBox(height: 8),
                for (final area in AreaAlcanceToken.todas) ...<Widget>[
                  DropdownButtonFormField<String>(
                    initialValue: _niveles[area.clave] ?? '',
                    decoration: InputDecoration(labelText: area.etiqueta),
                    items: const <DropdownMenuItem<String>>[
                      DropdownMenuItem<String>(
                        value: '',
                        child: Text('Sin acceso'),
                      ),
                      DropdownMenuItem<String>(
                        value: 'leer',
                        child: Text('Solo leer'),
                      ),
                      DropdownMenuItem<String>(
                        value: 'escribir',
                        child: Text('Leer y modificar'),
                      ),
                    ],
                    onChanged: _guardando
                        ? null
                        : (valor) => setState(
                            () => _niveles[area.clave] = valor ?? '',
                          ),
                  ),
                  const SizedBox(height: 12),
                ],
                if (_sinPermisos) ...<Widget>[
                  Text(
                    'Elige al menos un permiso.',
                    style: textTheme.bodySmall?.copyWith(
                      color: colores.rosePeligro,
                    ),
                  ),
                  const SizedBox(height: 12),
                ],
              ] else
                const SizedBox(height: 12),
              FilledButton(
                onPressed: (_sinPermisos || _guardando) ? null : _guardar,
                child: Text(_guardando ? 'Guardando…' : 'Guardar permisos'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
