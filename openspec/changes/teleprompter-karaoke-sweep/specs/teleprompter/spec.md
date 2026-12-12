# Spec Delta

## Purpose

El avance del teleprompter se percibe por palabra, con un barrido que dura lo que el motor le asigna, para que el ojo acompañe al habla y no a la mecanografía.

## ADDED Requirements

### Requirement: El texto se enciende por palabra

El motor SHALL encender una palabra completa en cuanto empieza su primer carácter, nunca letra a letra. La unidad de encendido SHALL ser la palabra; el timeline por carácter SHALL conservarse para las pausas de puntuación y el piso de títulos.

#### Scenario: Palabra a velocidad lenta

- **GIVEN** el teleprompter está a 2,0 pal/s y llega una palabra de seis letras
- **WHEN** el motor enciende el primer carácter de la palabra
- **THEN** las seis letras se encienden juntas, sin escribir la palabra letra a letra

#### Scenario: Rebobinar sobre una palabra a medio encender

- **GIVEN** una palabra ya está encendida
- **WHEN** el lector rebobina hasta antes de esa palabra
- **THEN** la palabra se apaga al instante, sin barrido inverso

### Requirement: El barrido respeta el tempo y la puntuación

La palabra activa SHALL mostrar un barrido cuya duración sea la suma de las unidades de sus caracteres al wps activo, incluidas las pausas de puntuación. El barrido SHALL existir solo en el estado activo y SHALL recalcularse si la velocidad cambia en marcha.

#### Scenario: Coma dentro del barrido

- **GIVEN** la palabra activa termina en coma
- **WHEN** el motor programa sus caracteres
- **THEN** el barrido dura el tiempo de la palabra más la pausa de coma, sin adelantarse al siguiente paso

#### Scenario: Cambio de velocidad en marcha

- **GIVEN** una palabra está en barrido
- **WHEN** el lector sube la velocidad
- **THEN** las palabras siguientes usan la velocidad nueva y el barrido no se reinicia con la duración vieja

### Requirement: Los encabezados mantienen su coreografía de bloque

En un bloque de encabezado SHALL mantenerse el encendido de bloque con su coreografía; SHALL NOT aplicarse el barrido por palabra.

#### Scenario: Título seguido de cuerpo

- **GIVEN** un bloque `h2` y a continuación un párrafo
- **WHEN** el encendido entra en el `h2`
- **THEN** el título aparece completo con su coreografía y el barrido por palabra empieza en el cuerpo
