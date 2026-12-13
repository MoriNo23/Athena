# Spec Delta

## Purpose

La guía visual del teleprompter puede ser el barrido karaoke por palabra o un foco fijo en la banda de lectura, para quien prefiere que el texto fluya hacia los ojos en vez de perseguir un subrayado.

## ADDED Requirements

### Requirement: Guía por palabra (karaoke) por defecto

Con `guideStyle` en `karaoke` (defecto), la palabra activa SHALL mostrar el barrido de subrayado con la duración del timeline, como hasta ahora.

#### Scenario: Barrido activo por defecto

- **GIVEN** una instalación sin el ajuste (defaults o migración)
- **WHEN** se abre el teleprompter
- **THEN** la guía es karaoke y el barrido se ve en la palabra activa

### Requirement: Foco fijo sin barrido y con marcas en la banda

Con `guideStyle` en `foco`, la palabra activa SHALL seguir encendiéndose entera pero SHALL NOT mostrar barrido; el overlay SHALL mostrar dos marcas laterales a la altura de la banda focal (40 % del alto visible) y SHALL ocultarlas al entrar la inmersión.

#### Scenario: Foco sin barrido

- **GIVEN** `guideStyle` en `foco` y el teleprompter en marcha
- **WHEN** la palabra activa se enciende
- **THEN** no corre ninguna animación de barrido en ella y las marcas de la banda son visibles

#### Scenario: Inmersión oculta las marcas

- **GIVEN** modo foco con el teleprompter inmerso (sin actividad)
- **WHEN** la chrome se oculta por inmersión
- **THEN** las marcas de la banda también se ocultan

### Requirement: Persistencia espejada del ajuste

`guideStyle` SHALL persistir en el store (con migración desde v17), en `db/config.json` y en los defaults del motor offline, con saneado a `karaoke` ante valores desconocidos en los tres sitios.

#### Scenario: Estado v17 sin el campo

- **GIVEN** un estado persistido v17 sin `guideStyle`
- **WHEN** el store migra a v18
- **THEN** `guideStyle` queda en `karaoke` y el resto de ajustes se conserva
