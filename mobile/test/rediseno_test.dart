import 'dart:convert';
import 'dart:typed_data';

import 'package:cosmoflow_mobile/core/api/api_client.dart';
import 'package:cosmoflow_mobile/core/auth/almacenamiento_seguro.dart';
import 'package:cosmoflow_mobile/core/auth/sesion_store.dart';
import 'package:cosmoflow_mobile/core/auth/usuario_sesion.dart';
import 'package:cosmoflow_mobile/core/theme/tema_app.dart';
import 'package:cosmoflow_mobile/modules/metricas/models/metricas_model.dart';
import 'package:cosmoflow_mobile/modules/metricas/pages/mis_metricas_page.dart';
import 'package:cosmoflow_mobile/modules/notas/api/notas_api.dart';
import 'package:cosmoflow_mobile/modules/organizaciones/api/organizaciones_api.dart';
import 'package:cosmoflow_mobile/modules/organizaciones/pages/organizacion_detalle_page.dart';
import 'package:cosmoflow_mobile/modules/organizaciones/pages/organizaciones_page.dart';
import 'package:cosmoflow_mobile/modules/organizaciones/pages/proyecto_detalle_page.dart';
import 'package:cosmoflow_mobile/modules/tags/api/tags_api.dart';
import 'package:cosmoflow_mobile/modules/tareas/api/tareas_api.dart';
import 'package:cosmoflow_mobile/modules/tareas/widgets/calendario_tareas.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// API en memoria con una organización, dos proyectos y sus métricas.
class _Api implements HttpClientAdapter {
  Map<String, dynamic> fijados = <String, dynamic>{
    '10': <int>[21],
    '99': <int>[7],
  };
  final List<Uri> pedidas = <Uri>[];

  @override
  void close({bool force = false}) {}

  Map<String, dynamic> _proyecto(int id, String nombre, String color) =>
      <String, dynamic>{
        'id': id,
        'nombre': nombre,
        'descripcion': '',
        'estado': 'activo',
        'color': color,
        'progreso': <String, dynamic>{'tareas': 8, 'completadas': 5},
        'equipoIds': <int>[1],
        'integranteIds': <int>[5],
      };

  Object _respuesta(RequestOptions o) {
    final hoy = diaLocal(DateTime.now());
    final proyectos = <Object>[
      _proyecto(20, 'Lanzamiento v1', '#4F46E5'),
      _proyecto(21, 'Rediseño móvil', '#059669'),
    ];
    final miembro = <String, dynamic>{
      'usuarioId': 5,
      'nombre': 'Ana López',
      'email': 'ana@test.com',
      'isAdmin': true,
    };
    final organizacion = <String, dynamic>{
      'id': 10,
      'nombre': 'Saasil',
      'descripcion': 'Producto',
      'color': '#4F46E5',
      'isAdmin': true,
      'permisos': <String>[],
    };
    switch (o.uri.path.replaceFirst('/api', '')) {
      case '/preferencias':
        if (o.method == 'PUT') {
          fijados =
              (o.data as Map<String, dynamic>)['proyectosFijados']
                  as Map<String, dynamic>;
        }
        return <String, dynamic>{'proyectosFijados': fijados};
      case '/organizaciones':
        return _pagina(<Object>[organizacion]);
      case '/organizaciones/10':
        return organizacion;
      case '/organizaciones/10/proyectos':
        return proyectos;
      case '/organizaciones/10/miembros':
        return <Object>[miembro];
      case '/organizaciones/10/equipos':
        return <Object>[
          <String, dynamic>{
            'id': 1,
            'nombre': 'Mobile',
            'descripcion': '',
            'liderId': null,
            'miembros': <Object>[
              <String, dynamic>{'usuarioId': 5, 'puedeCrearTareas': true},
            ],
          },
        ];
      case '/organizaciones/10/invitaciones' || '/organizaciones/10/roles':
        return const <Object>[];
      case '/tareas/actividad':
        return <String, dynamic>{
          'datos': <Object>[
            <String, dynamic>{
              'id': 1,
              'evento': 'tarea.comentada',
              'datos': <String, dynamic>{'tareaId': 300},
              'actorId': 5,
              'ocurridoEn': '2026-12-20T15:00:00.000Z',
            },
          ],
          'nombres': <String, String>{'5': 'Ana López'},
          'tareas': <String, String>{'300': 'Preparar la demo'},
          'hayMas': false,
        };
      case '/tareas/metricas':
        return <String, dynamic>{
          'entregas': <String, dynamic>{
            'porSemana': <Object>[
              <String, dynamic>{
                'semana': semanasDe(periodo(12, DateTime.now())).last,
                'completadas': 4,
              },
              <String, dynamic>{
                'semana': semanasDe(periodo(12, DateTime.now()))[6],
                'completadas': 7,
              },
            ],
            'porProyecto': <Object>[
              <String, dynamic>{
                'proyectoId': 20,
                'completadas': 9,
                'cicloHoras': 60,
              },
              <String, dynamic>{
                'proyectoId': null,
                'completadas': 2,
                'cicloHoras': null,
              },
            ],
            'porOrganizacion': <Object>[
              <String, dynamic>{'organizacionId': 10, 'completadas': 9},
              <String, dynamic>{'organizacionId': null, 'completadas': 2},
            ],
          },
          'personas': <Object>[
            <String, dynamic>{
              'usuarioId': 5,
              'completadas': 9,
              'abiertas': 3,
              'cicloHoras': 20,
            },
          ],
          'tiempos': <String, dynamic>{
            'cicloHoras': 36.4,
            'revisionHoras': null,
            'aTiempo': 0.8,
            'conVencimiento': 5,
          },
          'salud': <String, dynamic>{
            'abiertas': 6,
            'vencidas': 2,
            'bloqueadas': 1,
            'sinResponsable': 0,
            'estancadas': 1,
          },
          'actividad': <Object>[
            <String, dynamic>{'dia': hoy, 'completadas': 4},
          ],
        };
      case '/tareas':
        return _pagina(<Object>[
          <String, dynamic>{
            'id': 300,
            'titulo': 'Preparar la demo',
            'estado': 'pendiente',
            'prioridad': 'alta',
            'fechaVencimiento': hoy,
            'organizacionId': 10,
            'proyectoId': 20,
          },
        ]);
      default:
        return _pagina(const <Object>[]);
    }
  }

  Map<String, dynamic> _pagina(List<Object> datos) => <String, dynamic>{
    'datos': datos,
    'pagina': 1,
    'limite': 25,
    'totalElementos': datos.length,
    'totalPaginas': 1,
  };

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    pedidas.add(options.uri);
    return ResponseBody.fromString(
      jsonEncode(_respuesta(options)),
      200,
      headers: <String, List<String>>{
        Headers.contentTypeHeader: <String>[Headers.jsonContentType],
      },
    );
  }
}

void main() {
  late _Api api;
  late SesionStore sesion;
  late ApiClient cliente;
  late OrganizacionesApi organizaciones;
  late TareasApi tareas;

  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    api = _Api();
    sesion = SesionStore(almacenamientoSeguro: MemoriaAlmacenamientoSeguro())
      ..establecerSesion(
        accessToken: 'jwt',
        usuario: const UsuarioSesion(
          id: 5,
          nombre: 'Ana López',
          email: 'ana@test.com',
          emailVerificado: true,
        ),
      );
    cliente = ApiClient(sesionStore: sesion);
    cliente.dio.httpClientAdapter = api;
    organizaciones = OrganizacionesApi(apiClient: cliente);
    tareas = TareasApi(apiClient: cliente);
  });

  Future<void> montar(WidgetTester tester, Widget pagina) async {
    // El ancho más estrecho que se soporta: aquí aparecen los desbordes.
    tester.view.physicalSize = const Size(360, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(theme: TemaApp.claro, home: pagina));
    await tester.pumpAndSettle();
  }

  Widget proyecto() => ProyectoDetallePage(
    key: UniqueKey(),
    organizacionId: 10,
    proyectoId: 20,
    sesionStore: sesion,
    organizacionesApi: organizaciones,
    tareasApi: tareas,
    notasApi: NotasApi(apiClient: cliente),
    tagsApi: TagsApi(apiClient: cliente),
  );

  test('periodo y semanas: días incluidos, de lunes en lunes', () {
    final rango = periodo(4, DateTime(2026, 12, 22));
    expect(rango, (desde: '2026-11-25', hasta: '2026-12-22'));
    expect(semanasDe(rango), <String>[
      '2026-11-23',
      '2026-11-30',
      '2026-12-07',
      '2026-12-14',
      '2026-12-21',
    ]);
  });

  test('formatearHoras pasa a días desde 48 h', () {
    expect(formatearHoras(null), '—');
    expect(formatearHoras(47.4), '47 h');
    expect(formatearHoras(48), '2 d');
    expect(formatearHoras(84), '3,5 d');
  });

  test('alternar un fijado conserva los de otras organizaciones', () async {
    final tras = await organizaciones.alternarProyectoFijado(10, 20);
    expect(tras[10], <int>[21, 20]);
    expect(tras[99], <int>[7]);
    expect((await organizaciones.alternarProyectoFijado(10, 21))[10], <int>[
      20,
    ]);
  });

  testWidgets('organización: resumen, fijar con la estrella y métricas', (
    tester,
  ) async {
    await montar(
      tester,
      OrganizacionDetallePage(
        id: 10,
        sesionStore: sesion,
        organizacionesApi: organizaciones,
        tareasApi: tareas,
        tagsApi: TagsApi(apiClient: cliente),
      ),
    );
    expect(find.text('Rediseño móvil'), findsOneWidget);
    expect(find.text('Lanzamiento v1'), findsNothing);
    expect(find.text('Preparar la demo'), findsOneWidget);

    await tester.tap(
      find.descendant(of: find.byType(Tab), matching: find.text('Proyectos')),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Fijar proyecto'));
    await tester.pumpAndSettle();
    expect(api.fijados['10'], <int>[21, 20]);

    final metricas = find.descendant(
      of: find.byType(Tab),
      matching: find.text('Métricas'),
    );
    await tester.ensureVisible(metricas);
    await tester.pumpAndSettle();
    await tester.tap(metricas);
    await tester.pumpAndSettle();
    expect(
      find.text('Completadas por semana · 11 en el periodo'),
      findsOneWidget,
    );
    expect(find.text('9 · 2,5 d'), findsOneWidget);
    expect(
      api.pedidas
          .lastWhere((u) => u.path.endsWith('/metricas'))
          .queryParameters['organizacionId'],
      '10',
    );
    await tester.scrollUntilVisible(
      find.text('Vencidas'),
      300,
      scrollable: find
          .descendant(
            of: find.byType(RefreshIndicator).last,
            matching: find.byType(Scrollable),
          )
          .first,
    );
    expect(find.text('80 %'), findsOneWidget);
  });

  testWidgets('organizaciones: los fijados son accesos directos', (
    tester,
  ) async {
    await montar(
      tester,
      OrganizacionesPage(
        organizacionesApi: organizaciones,
      ),
    );
    expect(find.widgetWithText(ActionChip, 'Rediseño móvil'), findsOneWidget);
  });

  testWidgets('proyecto: recuerda la vista elegida', (tester) async {
    await montar(tester, proyecto());
    expect(find.byType(CalendarioTareas), findsNothing);
    await tester.tap(find.text('Calendario'));
    await tester.pumpAndSettle();
    expect(find.byType(CalendarioTareas), findsOneWidget);
    expect(find.text('Preparar la demo'), findsOneWidget);

    await montar(tester, proyecto());
    expect(find.byType(CalendarioTareas), findsOneWidget);
  });

  testWidgets('mis métricas: sin organización y sin bloque de personas', (
    tester,
  ) async {
    await montar(
      tester,
      MisMetricasPage(tareasApi: tareas, organizacionesApi: organizaciones),
    );
    final uri = api.pedidas.firstWhere((u) => u.path.endsWith('/metricas'));
    expect(uri.queryParameters.keys, <String>['desde', 'hasta']);
    expect(find.text('Lanzamiento v1'), findsOneWidget);
    expect(find.text('Saasil'), findsOneWidget);
    expect(find.text('Personas'), findsNothing);
  });
}
