import 'package:cosmoflow_mobile/core/theme/tema_app.dart';
import 'package:cosmoflow_mobile/modules/notas/widgets/arrastre_notas.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('Arrastrable desplaza la lista al llegar al borde', (
    tester,
  ) async {
    final scroll = ScrollController();
    await tester.pumpWidget(
      MaterialApp(
        theme: TemaApp.claro,
        home: Scaffold(
          body: ListView(
            controller: scroll,
            children: <Widget>[
              for (var i = 0; i < 60; i++)
                Arrastrable(
                  elemento: (esCarpeta: false, id: i, nombre: 'Nota $i'),
                  child: SizedBox(height: 56, child: Text('Nota $i')),
                ),
            ],
          ),
        ),
      ),
    );

    final gesto = await tester.startGesture(
      tester.getCenter(find.text('Nota 0')),
    );
    await tester.pump(kLongPressTimeout + const Duration(milliseconds: 100));
    final alto = tester.view.physicalSize.height / tester.view.devicePixelRatio;
    await gesto.moveTo(Offset(100, alto - 5));
    await tester.pump(const Duration(milliseconds: 500));
    await gesto.moveBy(const Offset(0, 1));
    await tester.pump(const Duration(milliseconds: 500));
    expect(scroll.offset, greaterThan(0));

    await gesto.up();
    await tester.pumpAndSettle();
  });
}
