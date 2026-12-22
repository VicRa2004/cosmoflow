import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/theme/colores_noche_indigo.dart';
import '../../../core/theme/tema_app.dart';
import '../../../core/widgets/avisos.dart';
import '../../../core/widgets/confirmar.dart';
import '../../../core/widgets/estados.dart';
import '../../../core/widgets/tarjeta_seccion.dart';
import '../api/perfil_api.dart';
import '../models/perfil_models.dart';
import '../widgets/permisos_token_sheet.dart';

/// `/perfil/conexiones`: gestión de tokens personales de la API y conexiones
/// de asistentes MCP (Claude, ChatGPT, Claude Code, OpenCode, Antigravity) con alcances.
class ConexionesPage extends StatefulWidget {
  const ConexionesPage({
    super.key,
    required this.perfilApi,
    this.cargarAlIniciar = true,
  });

  final PerfilApi perfilApi;
  final bool cargarAlIniciar;

  @override
  State<ConexionesPage> createState() => _ConexionesPageState();
}

class _ConexionesPageState extends State<ConexionesPage> {
  List<TokenPersonalDto> _tokens = const <TokenPersonalDto>[];
  String? _tokenRecienCreado;
  bool _cargando = false;
  String? _error;

  String get _urlMcp {
    final base = widget.perfilApi.apiClient.dio.options.baseUrl;
    final sinSlash = base.endsWith('/')
        ? base.substring(0, base.length - 1)
        : base;
    final origen = sinSlash.endsWith('/api')
        ? sinSlash.substring(0, sinSlash.length - 4)
        : sinSlash;
    return '$origen/mcp';
  }

  @override
  void initState() {
    super.initState();
    if (widget.cargarAlIniciar) _cargar();
  }

  Future<void> _cargar() async {
    setState(() {
      _cargando = _tokens.isEmpty;
      _error = null;
    });
    try {
      final lista = await widget.perfilApi.obtenerTokensPersonales();
      if (mounted) setState(() => _tokens = lista);
    } catch (_) {
      if (mounted && _tokens.isEmpty) {
        setState(
          () => _error = 'No se pudieron cargar tus tokens y conexiones.',
        );
      }
    } finally {
      if (mounted) setState(() => _cargando = false);
    }
  }

  Future<void> _copiar(String texto, String mensaje) async {
    await Clipboard.setData(ClipboardData(text: texto));
    if (!mounted) return;
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(mensaje)));
  }

  Future<void> _crearToken() async {
    final nombre = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      useSafeArea: true,
      builder: (_) => const _CrearTokenSheet(),
    );
    if (nombre == null || !mounted) return;
    TokenPersonalCreadoDto? creado;
    final ok = await ejecutarConAviso(
      context,
      () async => creado = await widget.perfilApi.crearTokenPersonal(nombre),
      error: 'No se pudo crear el token.',
    );
    if (ok && creado != null && mounted) {
      setState(() => _tokenRecienCreado = creado!.token);
      await _cargar();
    }
  }

  Future<void> _editarPermisos(TokenPersonalDto token) async {
    final guardado = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      useSafeArea: true,
      builder: (_) =>
          PermisosTokenSheet(token: token, perfilApi: widget.perfilApi),
    );
    if (guardado == true && mounted) await _cargar();
  }

  Future<void> _revocar(TokenPersonalDto token) async {
    final ok = await confirmar(
      context,
      titulo: '¿Revocar ${token.esConexion ? 'conexión' : 'token'}?',
      mensaje:
          '«${token.nombre}» dejará de funcionar al instante. Esta acción no se puede deshacer.',
      accion: 'Revocar',
    );
    if (!ok || !mounted) return;
    final hecho = await ejecutarConAviso(
      context,
      () => widget.perfilApi.revocarTokenPersonal(token.id),
      error: 'No se pudo revocar el token.',
      exito: 'Token revocado.',
    );
    if (hecho && mounted) await _cargar();
  }

  String _formatoFecha(DateTime fecha) {
    final l = fecha.toLocal();
    final d = l.day.toString().padLeft(2, '0');
    final m = l.month.toString().padLeft(2, '0');
    return '$d/$m/${l.year}';
  }

  @override
  Widget build(BuildContext context) {
    final colores = context.colores;
    final textTheme = Theme.of(context).textTheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Tokens y conexiones MCP')),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _crearToken,
        icon: const Icon(LucideIcons.plus, size: 20),
        label: const Text('Nuevo token'),
      ),
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: _cargar,
          child: ListView(
            padding: const EdgeInsets.only(top: 12, bottom: 96),
            children: <Widget>[
              TarjetaSeccion(
                titulo: 'Servidor MCP (asistentes de IA)',
                mostrarDivisores: false,
                paddingInterno: const EdgeInsets.all(16),
                children: <Widget>[
                  Text(
                    'Conecta Claude, ChatGPT, Claude Code, OpenCode o Antigravity con esta dirección. Las conexiones autorizadas aparecen abajo y se revocan tras 90 días sin uso.',
                    style: textTheme.bodySmall?.copyWith(
                      color: colores.tintaSuave,
                    ),
                  ),
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 10,
                    ),
                    decoration: BoxDecoration(
                      color: colores.elevada,
                      borderRadius: BorderRadius.circular(TemaApp.radioControl),
                      border: Border.all(color: colores.borde),
                    ),
                    child: Row(
                      children: <Widget>[
                        Expanded(
                          child: SelectableText(
                            _urlMcp,
                            style: textTheme.bodySmall?.copyWith(
                              fontFamily: 'monospace',
                              color: colores.tinta,
                            ),
                          ),
                        ),
                        IconButton(
                          tooltip: 'Copiar dirección MCP',
                          onPressed: () =>
                              _copiar(_urlMcp, 'Dirección MCP copiada.'),
                          icon: const Icon(LucideIcons.copy, size: 18),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              if (_tokenRecienCreado != null) ...<Widget>[
                const SizedBox(height: 16),
                TarjetaSeccion(
                  titulo: 'Token recién creado',
                  mostrarDivisores: false,
                  paddingInterno: const EdgeInsets.all(16),
                  children: <Widget>[
                    Text(
                      'Copia el token ahora: no se volverá a mostrar.',
                      style: textTheme.bodySmall?.copyWith(
                        color: colores.amberAviso,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    const SizedBox(height: 10),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: colores.elevada,
                        borderRadius: BorderRadius.circular(
                          TemaApp.radioControl,
                        ),
                        border: Border.all(color: colores.borde),
                      ),
                      child: SelectableText(
                        _tokenRecienCreado!,
                        style: textTheme.bodySmall?.copyWith(
                          fontFamily: 'monospace',
                          color: colores.tinta,
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: <Widget>[
                        FilledButton.icon(
                          onPressed: () => _copiar(
                            _tokenRecienCreado!,
                            'Token copiado al portapapeles.',
                          ),
                          icon: const Icon(LucideIcons.copy, size: 16),
                          label: const Text('Copiar token'),
                        ),
                        TextButton(
                          onPressed: () =>
                              setState(() => _tokenRecienCreado = null),
                          child: const Text('Ya lo he guardado'),
                        ),
                      ],
                    ),
                  ],
                ),
              ],
              const SizedBox(height: 16),
              if (_cargando)
                const EstadoCargando()
              else if (_error != null)
                EstadoError(mensaje: _error!, onReintentar: _cargar)
              else if (_tokens.isEmpty)
                const EstadoVacio(
                  icono: LucideIcons.keyRound,
                  titulo: 'Sin tokens ni conexiones',
                  mensaje: 'Crea un token personal para la API o conecta un asistente MCP.',
                )
              else
                TarjetaSeccion(
                  titulo: 'Tokens y conexiones',
                  contador: _tokens.length,
                  divisorIndent: 16,
                  children: <Widget>[
                    for (final token in _tokens)
                      _FilaToken(
                        token: token,
                        fechaCreacion: _formatoFecha(token.createdAt),
                        fechaUltimoUso: token.ultimoUsoEn == null
                            ? null
                            : _formatoFecha(token.ultimoUsoEn!),
                        onPermisos: () => _editarPermisos(token),
                        onRevocar: () => _revocar(token),
                      ),
                  ],
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _FilaToken extends StatelessWidget {
  const _FilaToken({
    required this.token,
    required this.fechaCreacion,
    this.fechaUltimoUso,
    required this.onPermisos,
    required this.onRevocar,
  });

  final TokenPersonalDto token;
  final String fechaCreacion;
  final String? fechaUltimoUso;
  final VoidCallback onPermisos;
  final VoidCallback onRevocar;

  @override
  Widget build(BuildContext context) {
    final colores = context.colores;
    final textTheme = Theme.of(context).textTheme;
    final detalles = <String>[
      '…${token.pista}',
      'creado el $fechaCreacion',
      if (fechaUltimoUso != null) 'usado el $fechaUltimoUso' else 'sin usar',
    ].join(' · ');

    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              IconoCaja(
                icono: token.esConexion
                    ? LucideIcons.bot
                    : LucideIcons.keyRound,
                color: token.esConexion
                    ? colores.indigoMarca
                    : colores.tintaSuave,
                fondo: token.esConexion ? colores.indigoSuave : colores.elevada,
                dimension: 34,
                tamanoIcono: 17,
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Row(
                      children: <Widget>[
                        Flexible(
                          child: Text(
                            token.nombre,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: textTheme.bodyLarge?.copyWith(
                              fontWeight: FontWeight.w500,
                            ),
                          ),
                        ),
                        if (token.esConexion) ...<Widget>[
                          const SizedBox(width: 6),
                          InsigniaPill(
                            texto: 'MCP',
                            colorTexto: colores.indigoMarca,
                            colorFondo: colores.indigoSuave,
                          ),
                        ],
                      ],
                    ),
                    const SizedBox(height: 2),
                    Text(
                      detalles,
                      style: textTheme.bodySmall?.copyWith(
                        color: colores.tintaTenue,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: <Widget>[
              InsigniaPill(
                texto: token.esAccesoCompleto
                    ? 'Acceso completo'
                    : 'Permisos limitados (${token.alcances!.length})',
                colorTexto: token.esAccesoCompleto
                    ? colores.tintaSuave
                    : colores.amberAviso,
                colorFondo: token.esAccesoCompleto
                    ? colores.elevada
                    : colores.amberSuave,
              ),
              OutlinedButton.icon(
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(0, 36),
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 6,
                  ),
                ),
                onPressed: onPermisos,
                icon: const Icon(LucideIcons.shield, size: 15),
                label: const Text('Permisos'),
              ),
              TextButton.icon(
                style: TextButton.styleFrom(
                  foregroundColor: colores.rosePeligro,
                  minimumSize: const Size(0, 36),
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 6,
                  ),
                ),
                onPressed: onRevocar,
                icon: const Icon(LucideIcons.trash2, size: 15),
                label: const Text('Revocar'),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _CrearTokenSheet extends StatefulWidget {
  const _CrearTokenSheet();

  @override
  State<_CrearTokenSheet> createState() => _CrearTokenSheetState();
}

class _CrearTokenSheetState extends State<_CrearTokenSheet> {
  final _formKey = GlobalKey<FormState>();
  final _controlador = TextEditingController();

  @override
  void dispose() {
    _controlador.dispose();
    super.dispose();
  }

  void _enviar() {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    Navigator.of(context).pop(_controlador.text.trim());
  }

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      top: false,
      child: Padding(
        padding: EdgeInsets.fromLTRB(
          16,
          4,
          16,
          MediaQuery.viewInsetsOf(context).bottom + 20,
        ),
        child: Form(
          key: _formKey,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Text(
                'Nuevo token personal',
                style: Theme.of(context).textTheme.titleMedium,
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _controlador,
                autofocus: true,
                textCapitalization: TextCapitalization.sentences,
                textInputAction: TextInputAction.done,
                onFieldSubmitted: (_) => _enviar(),
                decoration: const InputDecoration(
                  labelText: 'Nombre',
                  hintText: 'Ej.: Claude Code',
                ),
                validator: (valor) {
                  if (valor == null || valor.trim().isEmpty) {
                    return 'Escribe un nombre para identificar el token.';
                  }
                  return null;
                },
              ),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: _enviar,
                child: const Text('Crear token'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
