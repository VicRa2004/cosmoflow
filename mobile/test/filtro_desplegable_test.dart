import 'package:cosmoflow_mobile/core/theme/tema_app.dart';
import 'package:cosmoflow_mobile/core/widgets/filtro_desplegable.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('FiltroDesplegable elige una opción y vuelve a «todos»', (
    tester,
  ) async {
    String? valor = 'a';
    await tester.pumpWidget(
      MaterialApp(
        theme: TemaApp.claro,
        home: Scaffold(
          body: StatefulBuilder(
            builder: (context, setState) => FiltroDesplegable<String>(
              titulo: 'Estado',
              textoTodos: 'Todos los estados',
              opciones: const <String, String>{'a': 'Abierta', 'b': 'Cerrada'},
              valor: valor,
              onChanged: (v) => setState(() => valor = v),
            ),
          ),
        ),
      ),
    );
    expect(find.text('Abierta'), findsOneWidget);

    await tester.tap(find.text('Abierta'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Cerrada'));
    await tester.pumpAndSettle();
    expect(valor, 'b');
    expect(find.text('Cerrada'), findsOneWidget);

    await tester.tap(find.text('Cerrada'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Todos los estados'));
    await tester.pumpAndSettle();
    expect(valor, isNull);
    expect(find.text('Todos los estados'), findsOneWidget);
  });
}
