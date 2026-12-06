import 'package:flutter/material.dart';

class MarcoLogo extends StatelessWidget {
  const MarcoLogo({super.key, this.size = 84});

  final double size;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Image.asset(
      isDark ? 'assets/marco-logo-dark.png' : 'assets/marco-logo-light.png',
      width: size,
      height: size,
      fit: BoxFit.contain,
    );
  }
}

class MarcoBadge extends StatelessWidget {
  const MarcoBadge({super.key, this.size = 28});

  final double size;

  @override
  Widget build(BuildContext context) {
    return Image.asset(
      'assets/marco-badge.png',
      width: size,
      height: size,
      fit: BoxFit.contain,
    );
  }
}
