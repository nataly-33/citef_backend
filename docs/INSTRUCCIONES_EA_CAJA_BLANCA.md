# GUÍA TÉCNICA DE PRUEBAS DE CAJA BLANCA Y MODELADO UML 2.5 EN ENTERPRISE ARCHITECT
## SISTEMA WEB CITEF (FCEE - UAGRM) | INGENIERÍA DE SOFTWARE 2

* **Proyecto:** Sistema Web de Gestión, Monitoreo en Tiempo Real y Predicción de Demanda Estudiantil mediante Machine Learning para los Laboratorios del CITEF (FCEE - UAGRM)
* **Docente Evaluador:** Ing. Junior Martínez
* **Autores:** Nataly Vanessa Martínez Martínez & Jael Mamani Sandoval
* **Estándares Aplicados:** IEEE 730 (Software Quality Assurance), ISO/IEC 25010, UML 2.5 (OMG), Complejidad Ciclomática de McCabe

---

# CASO DE USO 1 (CU18): VALIDACIÓN DE DISPONIBILIDAD Y SOLAPAMIENTO DE HORARIOS EN RESERVAS

* **Módulo:** Módulo 5 - Reservas Inteligentes de Salas y Asignación Docente
* **Clase Analizada:** `AlgoritmoDisponibilidadService` (invocado por `ReservasService`)
* **Archivo:** `citef_backend/src/modules/reservas/services/algoritmo-disponibilidad.service.ts`
* **Método Crítico:** `validarDisponibilidad(...)`

---

## 1.1. Código Fuente Real del Método

```typescript
  async validarDisponibilidad(
    id_sala: number,
    fecha_reserva: string,
    hora_inicio: string,
    hora_fin: string,
    cant_estimada_alumnos?: number,
    excluirIdReserva?: number | number[],
    tipo_reserva?: TipoReserva,
    validarCapacidad: boolean = true,
  ): Promise<ResultadoValidacionDisponibilidad> {
    // 1. Verificar existencia y operatividad de la sala
    const sala = await this.salaRepository.findOne({ where: { id_sala } });
    if (!sala) {
      throw new NotFoundException(`La sala con ID ${id_sala} no existe`);
    }

    if (!sala.activo) {
      throw new BadRequestException(
        `La sala ${sala.codigo_sala} se encuentra inactiva`,
      );
    }

    if (sala.estado_operativo !== 'OPERATIVA') {
      throw new BadRequestException(
        `La sala ${sala.codigo_sala} no está operativa (Estado actual: ${sala.estado_operativo})`,
      );
    }

    // 2. Validar capacidad de la sala si se especifica y aplica validación individual
    if (
      validarCapacidad &&
      cant_estimada_alumnos &&
      cant_estimada_alumnos > sala.cant_estudiantes
    ) {
      throw new BadRequestException(
        `La cantidad estimada (${cant_estimada_alumnos} alumnos) excede la capacidad de la sala ${sala.codigo_sala} (${sala.cant_estudiantes} puestos)`,
      );
    }

    // 3. Validar coherencia temporal y duración mínima (45 min)
    const minutosInicio = this.horaToMinutos(hora_inicio);
    const minutosFin = this.horaToMinutos(hora_fin);

    if (minutosFin <= minutosInicio) {
      throw new BadRequestException(
        'La hora de finalización debe ser estrictamente posterior a la hora de inicio',
      );
    }

    const duracion = minutosFin - minutosInicio;
    if (duracion < 45) {
      throw new BadRequestException(
        `La duración mínima de una reserva académica es de 45 minutos (duración solicitada: ${duracion} min)`,
      );
    }

    // 4. Validar que la fecha/hora no sea en el pasado
    this.validarNoEsPasado(fecha_reserva, hora_inicio);

    // 5. Query nativa / QueryBuilder para detección de solapamientos con reservas APROBADAS o EN_CURSO
    const qb = this.reservaRepository
      .createQueryBuilder('reserva')
      .leftJoinAndSelect('reserva.docente', 'docente')
      .leftJoinAndSelect('docente.usuario', 'usuario_docente')
      .leftJoinAndSelect('reserva.materia', 'materia')
      .where('reserva.id_sala = :id_sala', { id_sala })
      .andWhere('reserva.fecha_reserva = :fecha_reserva', { fecha_reserva })
      .andWhere('reserva.estado IN (:...estadosActivos)', {
        estadosActivos: [EstadoReserva.APROBADA, EstadoReserva.EN_CURSO],
      })
      .andWhere(
        '(reserva.hora_inicio < :hora_fin AND reserva.hora_fin > :hora_inicio)',
        {
          hora_inicio,
          hora_fin,
        },
      );

    if (excluirIdReserva !== undefined && excluirIdReserva !== null) {
      if (Array.isArray(excluirIdReserva)) {
        if (excluirIdReserva.length > 0) {
          qb.andWhere('reserva.id_reserva NOT IN (:...excluirIds)', {
            excluirIds: excluirIdReserva,
          });
        }
      } else {
        qb.andWhere('reserva.id_reserva != :excluirIdReserva', {
          excluirIdReserva,
        });
      }
    }

    const colisionAprobada = await qb.getOne();

    if (colisionAprobada) {
      const nombreDocente = colisionAprobada.docente?.usuario
        ? `${colisionAprobada.docente.usuario.nombres} ${colisionAprobada.docente.usuario.apellidos}`
        : colisionAprobada.codigo_docente;

      // Política de Prioridad Académica: Examen sobre Clase regular
      if (
        tipo_reserva === TipoReserva.EXAMEN &&
        colisionAprobada.tipo_reserva === TipoReserva.CLASE
      ) {
        return {
          disponible: true,
          mensaje: `Prioridad Académica Detectada: Existe una clase ordinaria de ${nombreDocente} (${colisionAprobada.materia?.sigla || ''} - ${colisionAprobada.materia?.nombre || 'Clase'}) en este turno. Al ser un EXAMEN, tiene prioridad. Al autorizarse el examen, el sistema notificará oportunamente al docente de la clase desplazada.`,
          reservaConflicto: {
            id_reserva: colisionAprobada.id_reserva,
            codigo_docente: colisionAprobada.codigo_docente,
            docente_nombre: nombreDocente,
            materia_nombre: colisionAprobada.materia?.nombre,
            hora_inicio: colisionAprobada.hora_inicio,
            hora_fin: colisionAprobada.hora_fin,
            estado: colisionAprobada.estado,
            tipo_reserva: colisionAprobada.tipo_reserva,
            esDesplazable: true,
          },
        };
      }

      return {
        disponible: false,
        mensaje: `Conflicto horario: La sala ${sala.codigo_sala} ya se encuentra reservada de ${colisionAprobada.hora_inicio} a ${colisionAprobada.hora_fin} por ${nombreDocente} (${colisionAprobada.materia?.nombre || 'Clase'}) [Tipo: ${colisionAprobada.tipo_reserva || 'CLASE'}]`,
        reservaConflicto: {
          id_reserva: colisionAprobada.id_reserva,
          codigo_docente: colisionAprobada.codigo_docente,
          docente_nombre: nombreDocente,
          materia_nombre: colisionAprobada.materia?.nombre,
          hora_inicio: colisionAprobada.hora_inicio,
          hora_fin: colisionAprobada.hora_fin,
          estado: colisionAprobada.estado,
          tipo_reserva: colisionAprobada.tipo_reserva,
          esDesplazable: false,
        },
      };
    }

    return {
      disponible: true,
      mensaje: `Horario plenamente disponible en la sala ${sala.codigo_sala} para la fecha ${fecha_reserva}`,
    };
  }
```

---

## 1.2. Especificación para Diagrama de Secuencia UML 2.5 en Enterprise Architect

* **Diagram Type:** Sequence Diagram (`sd CU18_ValidarDisponibilidad`)
* **Lifelines:**
  1. `docente: Actor` (Estereotipo `<<actor>>`)
  2. `controller: ReservasController` (Estereotipo `<<boundary>>`)
  3. `reservaService: ReservasService` (Estereotipo `<<control>>`)
  4. `algoritmoService: AlgoritmoDisponibilidadService` (Estereotipo `<<control>>`)
  5. `salaRepo: Repository<LaboratorioSala>` (Estereotipo `<<entity>>`)
  6. `reservaRepo: Repository<ReservaSala>` (Estereotipo `<<entity>>`)

### Flujo Cronológico de Mensajes y Fragmentos Combinados

1. `docente -> controller: 1: GET /api/v1/reservas/validar-disponibilidad(id_sala, fecha, hora_inicio, hora_fin, cant_alumnos, tipo_reserva)`
2. `controller -> reservaService: 2: validarDisponibilidad(dto)`
3. `reservaService -> algoritmoService: 3: validarDisponibilidad(id_sala, fecha, h_ini, h_fin, cant, tipo)`
4. `algoritmoService -> salaRepo: 4: findOne({ where: { id_sala } })`
5. `salaRepo --> algoritmoService: 5: sala`

* **Fragmento Combinado `alt` [Validación Existencia Sala]**:
  * Guarda: `[sala == null]`
    * `algoritmoService --> controller: 6: throw NotFoundException("Sala no existe")`
    * `controller --> docente: 7: 404 Not Found`
  * Guarda: `[else: sala != null]`

* **Fragmento Combinado `alt` [Validación Activo y Operatividad]**:
  * Guarda: `[!sala.activo || sala.estado_operativo != 'OPERATIVA']`
    * `algoritmoService --> controller: 8: throw BadRequestException("Sala inactiva o no operativa")`
    * `controller --> docente: 9: 400 Bad Request`
  * Guarda: `[else: sala operativa]`

* **Fragmento Combinado `opt` [Validación Capacidad Máxima de Sala]**:
  * Guarda: `[validarCapacidad && cant_estimada > sala.cant_estudiantes]`
    * `algoritmoService --> controller: 10: throw BadRequestException("Excede capacidad de sala")`
    * `controller --> docente: 11: 400 Bad Request`

* **Fragmento Combinado `alt` [Validación Coherencia Horaria y Duración >= 45 min]**:
  * Guarda: `[minutosFin <= minutosInicio || duracion < 45]`
    * `algoritmoService --> controller: 12: throw BadRequestException("Horario incoherente o duración < 45m")`
    * `controller --> docente: 13: 400 Bad Request`
  * Guarda: `[else: rango horario válido]`

6. `algoritmoService -> algoritmoService: 14: validarNoEsPasado(fecha_reserva, hora_inicio)`
7. `algoritmoService -> reservaRepo: 15: createQueryBuilder().where(...solapamiento...).getOne()`
8. `reservaRepo --> algoritmoService: 16: colisionAprobada`

* **Fragmento Combinado `alt` [Detección de Colisiones y Política de Prioridad Académica]**:
  * Guarda: `[colisionAprobada != null]`
    * **Sub-fragmento `alt` [Prioridad Examen vs Clase]**:
      * Guarda: `[tipo_reserva == EXAMEN && colisionAprobada.tipo == CLASE]`
        * `algoritmoService --> reservaService: 17: return { disponible: true, esDesplazable: true, mensaje: "Prioridad Examen" }`
      * Guarda: `[else: conflicto no desplazable]`
        * `algoritmoService --> reservaService: 18: return { disponible: false, esDesplazable: false, mensaje: "Conflicto Horario" }`
  * Guarda: `[else: colisionAprobada == null]`
    * `algoritmoService --> reservaService: 19: return { disponible: true, mensaje: "Horario plenamente disponible" }`

9. `reservaService --> controller: 20: return ResultadoValidacion`
10. `controller --> docente: 21: 200 OK (Resultado JSON)`

---

## 1.3. Tabla de Nodos y Procesos del Algoritmo

| Paso | Tipo de Sentencia | Código / Acción Representada |
| :---: | :---: | :--- |
| **1** | Entrada / Proceso | Inicio de función y consulta: `sala = await salaRepository.findOne(...)` |
| **2** | Decisión | `if (!sala)` |
| **3** | Retorno / Excepción | `throw new NotFoundException("La sala con ID ... no existe")` |
| **4** | Decisión | `if (!sala.activo)` |
| **5** | Retorno / Excepción | `throw new BadRequestException("La sala se encuentra inactiva")` |
| **6** | Decisión | `if (sala.estado_operativo !== 'OPERATIVA')` |
| **7** | Retorno / Excepción | `throw new BadRequestException("La sala no está operativa")` |
| **8** | Decisión | `if (validarCapacidad && cant_estimada_alumnos > sala.cant_estudiantes)` |
| **9** | Retorno / Excepción | `throw new BadRequestException("Cantidad estimada excede capacidad")` |
| **10** | Proceso | Conversión temporal: `minutosInicio = horaToMinutos(...); minutosFin = horaToMinutos(...)` |
| **11** | Decisión | `if (minutosFin <= minutosInicio)` |
| **12** | Retorno / Excepción | `throw new BadRequestException("Hora final debe ser posterior a inicio")` |
| **13** | Proceso | Cálculo duración: `duracion = minutosFin - minutosInicio` |
| **14** | Decisión | `if (duracion < 45)` |
| **15** | Retorno / Excepción | `throw new BadRequestException("Duración mínima es de 45 minutos")` |
| **16** | Proceso | `validarNoEsPasado(...)` y ejecución QueryBuilder de solapamiento en BD |
| **17** | Decisión | `if (colisionAprobada)` |
| **18** | Decisión | `if (tipo_reserva === EXAMEN && colisionAprobada.tipo_reserva === CLASE)` |
| **19** | Retorno Exitoso | `return { disponible: true, esDesplazable: true, mensaje: "Prioridad..." }` |
| **20** | Retorno Conflicto | `return { disponible: false, esDesplazable: false, mensaje: "Conflicto..." }` |
| **21** | Retorno Libre | `return { disponible: true, mensaje: "Horario plenamente disponible" }` |

---

## 1.4. Especificación del Grafo de Flujo de Control (CFG)

### Definición de Nodos del Grafo
* **$N_1$**: Entrada y verificación `findOne`. Decisión `!sala` (Paso 1, 2)
* **$N_2$**: Excepción `NotFoundException` (Paso 3) [Nodo terminal de fallo]
* **$N_3$**: Decisión `!sala.activo` (Paso 4)
* **$N_4$**: Excepción `BadRequestException(inactiva)` (Paso 5) [Nodo terminal de fallo]
* **$N_5$**: Decisión `sala.estado_operativo !== 'OPERATIVA'` (Paso 6)
* **$N_6$**: Excepción `BadRequestException(no operativa)` (Paso 7) [Nodo terminal de fallo]
* **$N_7$**: Decisión `cant_estimada > capacidad` (Paso 8)
* **$N_8$**: Excepción `BadRequestException(capacidad)` (Paso 9) [Nodo terminal de fallo]
* **$N_9$**: Conversión a minutos y decisión `minutosFin <= minutosInicio` (Paso 10, 11)
* **$N_{10}$**: Excepción `BadRequestException(horaFin)` (Paso 12) [Nodo terminal de fallo]
* **$N_{11}$**: Cálculo duración y decisión `duracion < 45` (Paso 13, 14)
* **$N_{12}$**: Excepción `BadRequestException(duracion)` (Paso 15) [Nodo terminal de fallo]
* **$N_{13}$**: Query solapamiento en BD y decisión `colisionAprobada != null` (Paso 16, 17)
* **$N_{14}$**: Decisión de prioridad `tipo == EXAMEN && colision == CLASE` (Paso 18)
* **$N_{15}$**: Retorno disponible con prioridad académica desplazable (Paso 19) [Nodo terminal]
* **$N_{16}$**: Retorno no disponible por conflicto horario (Paso 20) [Nodo terminal]
* **$N_{17}$**: Retorno disponible sin colisión (Paso 21) [Nodo terminal]

### Lista de Aristas Dirigidas ($A$)
1. $(N_1 \rightarrow N_2)$ [Condición True: sala no existe]
2. $(N_1 \rightarrow N_3)$ [Condición False: sala existe]
3. $(N_3 \rightarrow N_4)$ [Condición True: inactiva]
4. $(N_3 \rightarrow N_5)$ [Condición False: activa]
5. $(N_5 \rightarrow N_6)$ [Condición True: no operativa]
6. $(N_5 \rightarrow N_7)$ [Condición False: operativa]
7. $(N_7 \rightarrow N_8)$ [Condición True: excede aforo]
8. $(N_7 \rightarrow N_9)$ [Condición False: aforo conforme]
9. $(N_9 \rightarrow N_{10})$ [Condición True: horaFin <= horaInicio]
10. $(N_9 \rightarrow N_{11})$ [Condición False: horario congruente]
11. $(N_{11} \rightarrow N_{12})$ [Condición True: duracion < 45 min]
12. $(N_{11} \rightarrow N_{13})$ [Condición False: duracion >= 45 min]
13. $(N_{13} \rightarrow N_{14})$ [Condición True: colisión detectada]
14. $(N_{13} \rightarrow N_{17})$ [Condición False: sin colisión]
15. $(N_{14} \rightarrow N_{15})$ [Condición True: examen sobre clase regular]
16. $(N_{14} \rightarrow N_{16})$ [Condición False: clase/clase o examen/examen]

* **Total de Nodos ($N$):** 17
* **Total de Aristas ($A$):** 16 (considerando ramas directas; si unificamos salidas terminales a un nodo sumidero $N_F$, $N = 18$ y $A = 25$).

### Cálculo de Complejidad Ciclomática $V(G)$
1. **Por Nodos Predicado ($P$):**
   * Puntos de decisión: $N_1, N_3, N_5, N_7, N_9, N_{11}, N_{13}, N_{14} \implies P = 8$.
   * $$V(G) = P + 1 = 8 + 1 = \mathbf{9}$$
2. **Por Aristas y Nodos (con nodo terminal único unificado $N_F$):**
   * Nodos: $17 + 1 = 18$.
   * Aristas hacia $N_F$: $N_2, N_4, N_6, N_8, N_{10}, N_{12}, N_{15}, N_{16}, N_{17} \rightarrow N_F$ (9 aristas) $+ 16 = 25$ aristas.
   * $$V(G) = A - N + 2 = 25 - 18 + 2 = \mathbf{9}$$
3. **Por Regiones Encerradas ($R$):**
   * 8 regiones acotadas $+ 1$ región abierta infinita $\implies R = \mathbf{9}$.

### Matriz de Conexiones ($17 \times 17$)

```
      N1  N2  N3  N4  N5  N6  N7  N8  N9 N10 N11 N12 N13 N14 N15 N16 N17
N1  [  0,  1,  1,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0 ]
N2  [  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0 ]
N3  [  0,  0,  0,  1,  1,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0 ]
N4  [  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0 ]
N5  [  0,  0,  0,  0,  0,  1,  1,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0 ]
N6  [  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0 ]
N7  [  0,  0,  0,  0,  0,  0,  0,  1,  1,  0,  0,  0,  0,  0,  0,  0,  0 ]
N8  [  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0 ]
N9  [  0,  0,  0,  0,  0,  0,  0,  0,  0,  1,  1,  0,  0,  0,  0,  0,  0 ]
N10 [  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0 ]
N11 [  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  1,  1,  0,  0,  0,  0 ]
N12 [  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0 ]
N13 [  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  1,  0,  0,  1 ]
N14 [  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  1,  1,  0 ]
N15 [  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0 ]
N16 [  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0 ]
N17 [  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0 ]
```

### Caminos Básicos Independientes ($C_1 \dots C_9$)
* **$C_1$**: $N_1 \rightarrow N_2$
* **$C_2$**: $N_1 \rightarrow N_3 \rightarrow N_4$
* **$C_3$**: $N_1 \rightarrow N_3 \rightarrow N_5 \rightarrow N_6$
* **$C_4$**: $N_1 \rightarrow N_3 \rightarrow N_5 \rightarrow N_7 \rightarrow N_8$
* **$C_5$**: $N_1 \rightarrow N_3 \rightarrow N_5 \rightarrow N_7 \rightarrow N_9 \rightarrow N_{10}$
* **$C_6$**: $N_1 \rightarrow N_3 \rightarrow N_5 \rightarrow N_7 \rightarrow N_9 \rightarrow N_{11} \rightarrow N_{12}$
* **$C_7$**: $N_1 \rightarrow N_3 \rightarrow N_5 \rightarrow N_7 \rightarrow N_9 \rightarrow N_{11} \rightarrow N_{13} \rightarrow N_{17}$
* **$C_8$**: $N_1 \rightarrow N_3 \rightarrow N_5 \rightarrow N_7 \rightarrow N_9 \rightarrow N_{11} \rightarrow N_{13} \rightarrow N_{14} \rightarrow N_{15}$
* **$C_9$**: $N_1 \rightarrow N_3 \rightarrow N_5 \rightarrow N_7 \rightarrow N_9 \rightarrow N_{11} \rightarrow N_{13} \rightarrow N_{14} \rightarrow N_{16}$

### Diseño de Casos de Prueba con Datos Reales CITEF

| ID Caso | Camino | Entradas del Sistema (`dto`) | Estado en Base de Datos | Salida Esperada |
| :--- | :---: | :--- | :--- | :--- |
| **CP-CU18-01** | $C_1$ | `id_sala: 999`, `fecha: '2026-11-25'`, `08:00-10:00` | Sala 999 no existe en `laboratorio_sala` | `404 Not Found: La sala con ID 999 no existe` |
| **CP-CU18-02** | $C_2$ | `id_sala: 1` (LAB-01), `fecha: '2026-11-25'` | `LAB-01` tiene `activo = false` | `400 Bad Request: La sala LAB-01 se encuentra inactiva` |
| **CP-CU18-03** | $C_3$ | `id_sala: 2` (LAB-02), `fecha: '2026-11-25'` | `LAB-02` tiene `estado_operativo = 'MANTENIMIENTO'` | `400 Bad Request: La sala no está operativa (MANTENIMIENTO)` |
| **CP-CU18-04** | $C_4$ | `id_sala: 1`, `cant_alumnos: 50` | `LAB-01` tiene `cant_estudiantes = 35` | `400 Bad Request: Cantidad estimada (50) excede capacidad (35)` |
| **CP-CU18-05** | $C_5$ | `hora_inicio: '10:00'`, `hora_fin: '09:00'` | Sala 1 operativa | `400 Bad Request: Hora de finalización debe ser posterior` |
| **CP-CU18-06** | $C_6$ | `hora_inicio: '10:00'`, `hora_fin: '10:30'` | Sala 1 operativa (Duración: 30 min) | `400 Bad Request: Duración mínima es de 45 minutos` |
| **CP-CU18-07** | $C_7$ | `id_sala: 1`, `fecha: '2026-11-25'`, `08:00-10:00` | Sin reservas aprobadas en dicha franja | `200 OK: { disponible: true, mensaje: "Horario plenamente disponible" }` |
| **CP-CU18-08** | $C_8$ | `id_sala: 1`, `08:00-10:00`, `tipo: 'EXAMEN'` | Reserva aprobada de `08:00-09:30` con `tipo: 'CLASE'` | `200 OK: { disponible: true, esDesplazable: true, mensaje: "Prioridad..." }` |
| **CP-CU18-09** | $C_9$ | `id_sala: 1`, `08:00-10:00`, `tipo: 'CLASE'` | Reserva aprobada de `09:00-11:00` con `tipo: 'CLASE'` | `200 OK: { disponible: false, esDesplazable: false, mensaje: "Conflicto..." }` |

---

# CASO DE USO 2 (CU13): ASIGNACIÓN DE EQUIPO CON BALANCEO DE DESGASTE Y COLA DE ESPERA

* **Módulo:** Módulo 4 - Control de Acceso y Monitoreo de Ocupación en Tiempo Real
* **Clase Analizada:** `OcupacionService`
* **Archivo:** `citef_backend/src/modules/ocupacion/services/ocupacion.service.ts`
* **Método Crítico:** `asignarEquipo(...)`

---

## 2.1. Código Fuente Real del Método

```typescript
  async asignarEquipo(
    dto: AsignarEquipoDto,
    idUsuarioAuxiliar: number,
    ip?: string,
  ) {
    // 1. Validar estudiante
    const estudiante = await this.estudianteRepo.findOne({
      where: { registro: dto.registro_estudiante.trim() },
    });

    if (!estudiante) {
      throw new NotFoundException(
        `El estudiante con registro ${dto.registro_estudiante} no se encuentra registrado en el sistema`,
      );
    }

    if (estudiante.sancionado) {
      throw new BadRequestException(
        `El estudiante presenta una sanción o investigación técnica pendiente: ${estudiante.motivo_sancion || 'Consulte en administración'}`,
      );
    }

    // 2. Validar que no tenga doble sesión activa
    const sesionPrevia = await this.sesionRepo.findOne({
      where: {
        registro_estudiante: estudiante.registro,
        estado: 'EN_CURSO',
      },
      relations: { computadora: { sala: true } },
    });

    if (sesionPrevia) {
      throw new ConflictException(
        `El estudiante ya cuenta con una sesión activa en la máquina ${sesionPrevia.computadora?.codigo_equipo || ''} (${sesionPrevia.computadora?.sala?.codigo_sala || ''}). Debe liberarla antes de una nueva asignación.`,
      );
    }

    // 3. Determinar equipo (manual vs automático)
    let equipoDestino: Computadora | null = null;
    const esAutomatica = !!dto.asignacion_automatica || !dto.id_computadora;

    if (esAutomatica) {
      equipoDestino = await this.sugerirEquipoBalanceado(dto.id_sala);
      if (!equipoDestino) {
        throw new BadRequestException(
          'No hay puestos de cómputo disponibles en esta sala',
        );
      }
    } else {
      equipoDestino = await this.computadoraRepo.findOne({
        where: {
          id_computadora: dto.id_computadora,
          id_sala: dto.id_sala,
          activo: true,
        },
      });

      if (!equipoDestino) {
        throw new NotFoundException(
          'La computadora seleccionada no existe en este laboratorio',
        );
      }

      if (equipoDestino.maquina_docente) {
        throw new BadRequestException(
          'La estación docente no puede asignarse a sesiones de alumnos libres',
        );
      }

      if (equipoDestino.estado_actual !== 'DISPONIBLE') {
        throw new ConflictException(
          'El equipo acaba de ser asignado por otro operador o no se encuentra disponible',
        );
      }
    }

    // 4. Transacción atómica
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // Bloqueo pesimista sobre la computadora
      const pcBloqueada = await queryRunner.manager.findOne(Computadora, {
        where: { id_computadora: equipoDestino.id_computadora },
        lock: { mode: 'pessimistic_write' },
      });

      if (!pcBloqueada || pcBloqueada.estado_actual !== 'DISPONIBLE') {
        throw new ConflictException(
          'El puesto de cómputo no se encuentra disponible en este instante',
        );
      }

      // Actualizar estado de computadora
      pcBloqueada.estado_actual = 'OCUPADA';
      await queryRunner.manager.save(pcBloqueada);

      // Crear sesión de uso
      const nuevaSesion = queryRunner.manager.create(AsignacionSesion, {
        id_computadora: pcBloqueada.id_computadora,
        registro_estudiante: estudiante.registro,
        id_motivo: dto.id_motivo,
        id_usuario_auxiliar: idUsuarioAuxiliar,
        fecha_hora_inicio: new Date(),
        asignacion_automatica: esAutomatica,
        observaciones: dto.observaciones || null,
        estado: 'EN_CURSO',
      });
      const sesionGuardada = await queryRunner.manager.save(nuevaSesion);

      // Si el estudiante estaba en cola de espera de esta sala, marcarlo como atendido
      const enCola = await queryRunner.manager.findOne(ColaEsperaSala, {
        where: {
          id_sala: dto.id_sala,
          registro_estudiante: estudiante.registro,
          estado_cola: 'EN_ESPERA',
        },
      });

      if (enCola) {
        const ahora = new Date();
        const esperaReal = Math.max(
          0,
          Math.round(
            ((ahora.getTime() - new Date(enCola.fecha_hora_llegada).getTime()) /
              60000) *
              10,
          ) / 10,
        );
        enCola.estado_cola = 'ATENDIDO';
        enCola.fecha_hora_atencion = ahora;
        enCola.tiempo_espera_real_min = esperaReal;
        await queryRunner.manager.save(enCola);
      }

      await queryRunner.commitTransaction();

      // Auditoría forense
      await this.auditoriaService.registrar({
        id_usuario: idUsuarioAuxiliar,
        accion: 'ASIGNAR_EQUIPO_COMPUTO',
        tabla_afectada: 'asignacion_sesion',
        id_registro_afectado: String(sesionGuardada.id_asignacion),
        valores_nuevos: {
          id_computadora: pcBloqueada.id_computadora,
          codigo_equipo: pcBloqueada.codigo_equipo,
          registro_estudiante: estudiante.registro,
          nombre_estudiante: `${estudiante.nombres} ${estudiante.apellidos}`,
          id_sala: dto.id_sala,
          asignacion_automatica: esAutomatica,
        },
        ip_cliente: ip,
      });

      // Emisión síncrona por WebSocket
      this.emitirActualizacionEstadoSala(dto.id_sala);

      return {
        mensaje: `Puesto ${pcBloqueada.codigo_equipo} asignado exitosamente a ${estudiante.nombres} ${estudiante.apellidos}`,
        sesion: sesionGuardada,
        computadora: pcBloqueada,
      };
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }
```

---

## 2.2. Especificación para Diagrama de Secuencia UML 2.5 en Enterprise Architect

* **Diagram Type:** Sequence Diagram (`sd CU13_AsignarEquipoComputo`)
* **Lifelines:**
  1. `auxiliar: Actor` (Estereotipo `<<actor>>`)
  2. `controller: OcupacionController` (Estereotipo `<<boundary>>`)
  3. `ocupacionService: OcupacionService` (Estereotipo `<<control>>`)
  4. `estudianteRepo: Repository<Estudiante>` (Estereotipo `<<entity>>`)
  5. `sesionRepo: Repository<AsignacionSesion>` (Estereotipo `<<entity>>`)
  6. `computadoraRepo: Repository<Computadora>` (Estereotipo `<<entity>>`)
  7. `queryRunner: QueryRunner` (Estereotipo `<<control>>`)
  8. `auditoriaService: AuditoriaService` (Estereotipo `<<control>>`)
  9. `gateway: OcupacionGateway` (Estereotipo `<<boundary>>`)

### Flujo Cronológico de Mensajes y Fragmentos Combinados

1. `auxiliar -> controller: 1: POST /api/v1/ocupacion/asignar(dto)`
2. `controller -> ocupacionService: 2: asignarEquipo(dto, idUsuarioAuxiliar, ip)`
3. `ocupacionService -> estudianteRepo: 3: findOne({ where: { registro } })`
4. `estudianteRepo --> ocupacionService: 4: estudiante`

* **Fragmento Combinado `alt` [Validación de Estudiante]**:
  * Guarda: `[estudiante == null]`
    * `ocupacionService --> controller: 5: throw NotFoundException("Estudiante no registrado")`
    * `controller --> auxiliar: 6: 404 Not Found`
  * Guarda: `[estudiante.sancionado == true]`
    * `ocupacionService --> controller: 7: throw BadRequestException("Estudiante sancionado")`
    * `controller --> auxiliar: 8: 400 Bad Request`
  * Guarda: `[else: estudiante regular y habilitado]`

5. `ocupacionService -> sesionRepo: 9: findOne({ where: { registro, estado: 'EN_CURSO' } })`
6. `sesionRepo --> ocupacionService: 10: sesionPrevia`

* **Fragmento Combinado `opt` [Doble Sesión Concurrente]**:
  * Guarda: `[sesionPrevia != null]`
    * `ocupacionService --> controller: 11: throw ConflictException("Estudiante ya tiene sesión activa")`
    * `controller --> auxiliar: 12: 409 Conflict`

* **Fragmento Combinado `alt` [Modo Asignación: Balanceo vs Manual]**:
  * Guarda: `[esAutomatica == true]`
    * `ocupacionService -> computadoraRepo: 13: sugerirEquipoBalanceado(id_sala)` (ORDER BY `horas_uso_acumuladas ASC`)
    * `computadoraRepo --> ocupacionService: 14: equipoDestino`
    * **Sub-fragmento `opt` [Sin Equipos Libres]**:
      * Guarda: `[equipoDestino == null]`
        * `ocupacionService --> controller: 15: throw BadRequestException("No hay puestos disponibles")`
        * `controller --> auxiliar: 16: 400 Bad Request`
  * Guarda: `[else: seleccion manual]`
    * `ocupacionService -> computadoraRepo: 17: findOne({ id_computadora, id_sala })`
    * `computadoraRepo --> ocupacionService: 18: equipoDestino`
    * **Sub-fragmento `alt` [Validaciones Puesto Manual]**:
      * Guarda: `[equipoDestino == null]`
        * `ocupacionService --> controller: 19: throw NotFoundException("Computadora no existe")`
      * Guarda: `[equipoDestino.maquina_docente == true]`
        * `ocupacionService --> controller: 20: throw BadRequestException("Estación docente restringida")`
      * Guarda: `[equipoDestino.estado_actual != 'DISPONIBLE']`
        * `ocupacionService --> controller: 21: throw ConflictException("Puesto no disponible")`

7. `ocupacionService -> queryRunner: 22: startTransaction()`
8. `ocupacionService -> queryRunner: 23: manager.findOne(Computadora, { lock: 'pessimistic_write' })`
9. `queryRunner --> ocupacionService: 24: pcBloqueada`

* **Fragmento Combinado `opt` [Conflicto de Concurrencia Bloqueo Pesimista]**:
  * Guarda: `[!pcBloqueada || pcBloqueada.estado != 'DISPONIBLE']`
    * `ocupacionService -> queryRunner: 25: rollbackTransaction()`
    * `ocupacionService --> controller: 26: throw ConflictException("Puesto ocupado concurrentemente")`

10. `ocupacionService -> queryRunner: 27: manager.save(pcBloqueada: OCUPADA)`
11. `ocupacionService -> queryRunner: 28: manager.save(nuevaSesion)`
12. `ocupacionService -> queryRunner: 29: manager.findOne(ColaEsperaSala)`
* **Fragmento Combinado `opt` [Atención de Estudiante en Cola de Espera]**:
  * Guarda: `[enCola != null]`
    * `ocupacionService -> queryRunner: 30: manager.save(enCola: ATENDIDO, esperaReal)`
13. `ocupacionService -> queryRunner: 31: commitTransaction()`
14. `ocupacionService -> auditoriaService: 32: registrar({ accion: 'ASIGNAR_EQUIPO_COMPUTO' })`
15. `ocupacionService ->> gateway: 33: emitirActualizacionEstadoSala(id_sala)` (Asíncrono WebSocket)
16. `ocupacionService --> controller: 34: return { mensaje, sesion, computadora }`
17. `controller --> auxiliar: 35: 201 Created`

---

## 2.3. Tabla de Nodos y Procesos del Algoritmo

| Paso | Tipo de Sentencia | Código / Acción Representada |
| :---: | :---: | :--- |
| **1** | Entrada / Proceso | Consulta de estudiante: `estudiante = await estudianteRepo.findOne(...)` |
| **2** | Decisión | `if (!estudiante)` |
| **3** | Retorno / Excepción | `throw new NotFoundException("Estudiante no registrado")` |
| **4** | Decisión | `if (estudiante.sancionado)` |
| **5** | Retorno / Excepción | `throw new BadRequestException("Estudiante sancionado...")` |
| **6** | Proceso | Consulta sesión activa: `sesionPrevia = await sesionRepo.findOne(...)` |
| **7** | Decisión | `if (sesionPrevia)` |
| **8** | Retorno / Excepción | `throw new ConflictException("Estudiante ya cuenta con sesión activa")` |
| **9** | Decisión | `if (esAutomatica)` (Evaluación balanceo vs manual) |
| **10** | Proceso | Balanceo: `equipoDestino = await sugerirEquipoBalanceado(...)` |
| **11** | Decisión | `if (!equipoDestino)` |
| **12** | Retorno / Excepción | `throw new BadRequestException("No hay puestos disponibles")` |
| **13** | Proceso | Selección manual: `equipoDestino = await computadoraRepo.findOne(...)` |
| **14** | Decisión | `if (!equipoDestino)` |
| **15** | Retorno / Excepción | `throw new NotFoundException("Computadora no existe")` |
| **16** | Decisión | `if (equipoDestino.maquina_docente)` |
| **17** | Retorno / Excepción | `throw new BadRequestException("Estación docente reservada")` |
| **18** | Decisión | `if (equipoDestino.estado_actual !== 'DISPONIBLE')` |
| **19** | Retorno / Excepción | `throw new ConflictException("Equipo no disponible")` |
| **20** | Proceso | Inicio transacción: `queryRunner.startTransaction()` y lock pesimista |
| **21** | Decisión | `if (!pcBloqueada || pcBloqueada.estado_actual !== 'DISPONIBLE')` |
| **22** | Retorno / Excepción | `rollbackTransaction()` y `throw new ConflictException("Conflicto concurrencia")` |
| **23** | Proceso | Actualizar PC a `OCUPADA`, crear sesión y verificar cola de espera |
| **24** | Decisión | `if (enCola)` |
| **25** | Proceso | Marcar `enCola.estado_cola = 'ATENDIDO'` y calcular `tiempo_espera_real_min` |
| **26** | Retorno Exitoso | `commitTransaction()`, auditoría forense, emisión WebSocket y return |

---

## 2.4. Especificación del Grafo de Flujo de Control (CFG)

### Definición de Nodos del Grafo
* **$N_1$**: Inicio y verificación `!estudiante` (Paso 1, 2)
* **$N_2$**: Excepción `NotFoundException(estudiante)` (Paso 3) [Terminal fallo]
* **$N_3$**: Verificación `estudiante.sancionado` (Paso 4)
* **$N_4$**: Excepción `BadRequestException(sancion)` (Paso 5) [Terminal fallo]
* **$N_5$**: Consulta sesión previa y decisión `sesionPrevia != null` (Paso 6, 7)
* **$N_6$**: Excepción `ConflictException(doble sesión)` (Paso 8) [Terminal fallo]
* **$N_7$**: Bifurcación `esAutomatica` (Paso 9)
* **$N_8$**: Balanceo de desgaste y decisión `!equipoDestino` (Paso 10, 11)
* **$N_9$**: Excepción `BadRequestException(sin puestos)` (Paso 12) [Terminal fallo]
* **$N_{10}$**: Búsqueda manual y decisión `!equipoDestino` (Paso 13, 14)
* **$N_{11}$**: Excepción `NotFoundException(pc manual)` (Paso 15) [Terminal fallo]
* **$N_{12}$**: Decisión `equipoDestino.maquina_docente` (Paso 16)
* **$N_{13}$**: Excepción `BadRequestException(docente)` (Paso 17) [Terminal fallo]
* **$N_{14}$**: Decisión `equipoDestino.estado_actual !== 'DISPONIBLE'` (Paso 18)
* **$N_{15}$**: Excepción `ConflictException(manual no disp)` (Paso 19) [Terminal fallo]
* **$N_{16}$**: Lock pesimista y decisión concurrencia `!pcBloqueada || estado != DISPONIBLE` (Paso 20, 21)
* **$N_{17}$**: Rollback y excepción `ConflictException(concurrencia)` (Paso 22) [Terminal fallo]
* **$N_{18}$**: Guardar sesión, PC ocupada y decisión `if (enCola)` (Paso 23, 24)
* **$N_{19}$**: Actualizar cola de espera a `ATENDIDO` con tiempo real (Paso 25)
* **$N_{20}$**: `commitTransaction()`, Auditoría CU4, WebSocket y Retorno Éxito (Paso 26) [Terminal éxito]

### Lista de Aristas Dirigidas ($A$)
1. $(N_1 \rightarrow N_2)$ [True: estudiante no existe]
2. $(N_1 \rightarrow N_3)$ [False: estudiante existe]
3. $(N_3 \rightarrow N_4)$ [True: estudiante sancionado]
4. $(N_3 \rightarrow N_5)$ [False: estudiante habilitado]
5. $(N_5 \rightarrow N_6)$ [True: tiene sesión activa]
6. $(N_5 \rightarrow N_7)$ [False: sin sesión activa]
7. $(N_7 \rightarrow N_8)$ [True: asignación automática]
8. $(N_7 \rightarrow N_{10})$ [False: asignación manual]
9. $(N_8 \rightarrow N_9)$ [True: sin equipos libres en balanceo]
10. $(N_8 \rightarrow N_{16})$ [False: equipo balanceado seleccionado]
11. $(N_{10} \rightarrow N_{11})$ [True: equipo manual no existe]
12. $(N_{10} \rightarrow N_{12})$ [False: equipo manual existe]
13. $(N_{12} \rightarrow N_{13})$ [True: máquina docente]
14. $(N_{12} \rightarrow N_{14})$ [False: máquina estudiante]
15. $(N_{14} \rightarrow N_{15})$ [True: no disponible]
16. $(N_{14} \rightarrow N_{16})$ [False: disponible]
17. $(N_{16} \rightarrow N_{17})$ [True: colisión de bloqueo pesimista]
18. $(N_{16} \rightarrow N_{18})$ [False: bloqueo adquirido exitosamente]
19. $(N_{18} \rightarrow N_{19})$ [True: estudiante estaba en cola]
20. $(N_{18} \rightarrow N_{20})$ [False: estudiante no estaba en cola]
21. $(N_{19} \rightarrow N_{20})$ [Flujo secuencial post-atención de cola]

* **Total de Nodos ($N$):** 20
* **Total de Aristas ($A$):** 21 (al unificar los nodos terminales a un sumidero $N_F$, $N = 21$ y $A = 30$).

### Cálculo de Complejidad Ciclomática $V(G)$
1. **Por Nodos Predicado ($P$):**
   * Predicados: $N_1, N_3, N_5, N_7, N_8, N_{10}, N_{12}, N_{14}, N_{16}, N_{18} \implies P = 10$.
   * $$V(G) = P + 1 = 10 + 1 = \mathbf{11}$$
2. **Por Aristas y Nodos (con sumidero $N_F$):**
   * Nodos: $20 + 1 = 21$.
   * Aristas hacia $N_F$: $N_2, N_4, N_6, N_9, N_{11}, N_{13}, N_{15}, N_{17}, N_{20} \rightarrow N_F$ (9 aristas) $+ 21 = 30$ aristas.
   * $$V(G) = A - N + 2 = 30 - 21 + 2 = \mathbf{11}$$
3. **Por Regiones Encerradas ($R$):**
   * 10 regiones cerradas $+ 1$ región abierta $\implies R = \mathbf{11}$.

### Matriz de Conexiones ($20 \times 20$)
```
      N1 N2 N3 N4 N5 N6 N7 N8 N9 N10 N11 N12 N13 N14 N15 N16 N17 N18 N19 N20
N1  [  0, 1, 1, 0, 0, 0, 0, 0, 0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0 ]
N2  [  0, 0, 0, 0, 0, 0, 0, 0, 0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0 ]
N3  [  0, 0, 0, 1, 1, 0, 0, 0, 0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0 ]
N4  [  0, 0, 0, 0, 0, 0, 0, 0, 0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0 ]
N5  [  0, 0, 0, 0, 0, 1, 1, 0, 0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0 ]
N6  [  0, 0, 0, 0, 0, 0, 0, 0, 0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0 ]
N7  [  0, 0, 0, 0, 0, 0, 0, 1, 0,  1,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0 ]
N8  [  0, 0, 0, 0, 0, 0, 0, 0, 1,  0,  0,  0,  0,  0,  0,  1,  0,  0,  0,  0 ]
N9  [  0, 0, 0, 0, 0, 0, 0, 0, 0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0 ]
N10 [  0, 0, 0, 0, 0, 0, 0, 0, 0,  0,  1,  1,  0,  0,  0,  0,  0,  0,  0,  0 ]
N11 [  0, 0, 0, 0, 0, 0, 0, 0, 0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0 ]
N12 [  0, 0, 0, 0, 0, 0, 0, 0, 0,  0,  0,  0,  1,  1,  0,  0,  0,  0,  0,  0 ]
N13 [  0, 0, 0, 0, 0, 0, 0, 0, 0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0 ]
N14 [  0, 0, 0, 0, 0, 0, 0, 0, 0,  0,  0,  0,  0,  0,  1,  1,  0,  0,  0,  0 ]
N15 [  0, 0, 0, 0, 0, 0, 0, 0, 0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0 ]
N16 [  0, 0, 0, 0, 0, 0, 0, 0, 0,  0,  0,  0,  0,  0,  0,  0,  1,  1,  0,  0 ]
N17 [  0, 0, 0, 0, 0, 0, 0, 0, 0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0 ]
N18 [  0, 0, 0, 0, 0, 0, 0, 0, 0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  1,  1 ]
N19 [  0, 0, 0, 0, 0, 0, 0, 0, 0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  1 ]
N20 [  0, 0, 0, 0, 0, 0, 0, 0, 0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0,  0 ]
```

### Caminos Básicos Independientes ($C_1 \dots C_{11}$)
* **$C_1$**: $N_1 \rightarrow N_2$
* **$C_2$**: $N_1 \rightarrow N_3 \rightarrow N_4$
* **$C_3$**: $N_1 \rightarrow N_3 \rightarrow N_5 \rightarrow N_6$
* **$C_4$**: $N_1 \rightarrow N_3 \rightarrow N_5 \rightarrow N_7 \rightarrow N_8 \rightarrow N_9$
* **$C_5$**: $N_1 \rightarrow N_3 \rightarrow N_5 \rightarrow N_7 \rightarrow N_{10} \rightarrow N_{11}$
* **$C_6$**: $N_1 \rightarrow N_3 \rightarrow N_5 \rightarrow N_7 \rightarrow N_{10} \rightarrow N_{12} \rightarrow N_{13}$
* **$C_7$**: $N_1 \rightarrow N_3 \rightarrow N_5 \rightarrow N_7 \rightarrow N_{10} \rightarrow N_{12} \rightarrow N_{14} \rightarrow N_{15}$
* **$C_8$**: $N_1 \rightarrow N_3 \rightarrow N_5 \rightarrow N_7 \rightarrow N_8 \rightarrow N_{16} \rightarrow N_{17}$
* **$C_9$**: $N_1 \rightarrow N_3 \rightarrow N_5 \rightarrow N_7 \rightarrow N_8 \rightarrow N_{16} \rightarrow N_{18} \rightarrow N_{20}$
* **$C_{10}$**: $N_1 \rightarrow N_3 \rightarrow N_5 \rightarrow N_7 \rightarrow N_8 \rightarrow N_{16} \rightarrow N_{18} \rightarrow N_{19} \rightarrow N_{20}$
* **$C_{11}$**: $N_1 \rightarrow N_3 \rightarrow N_5 \rightarrow N_7 \rightarrow N_{10} \rightarrow N_{12} \rightarrow N_{14} \rightarrow N_{16} \rightarrow N_{18} \rightarrow N_{20}$

### Diseño de Casos de Prueba con Datos Reales CITEF

| ID Caso | Camino | Datos de Entrada (`AsignarEquipoDto`) | Estado Inicial en BD | Salida Esperada |
| :--- | :---: | :--- | :--- | :--- |
| **CP-CU13-01** | $C_1$ | `registro: '999999999'`, `id_sala: 1` | Registro 999999999 no existe | `404 Not Found: El estudiante con registro 999999999 no se encuentra registrado` |
| **CP-CU13-02** | $C_2$ | `registro: '220011223'`, `id_sala: 1` | Estudiante con `sancionado = true` | `400 Bad Request: El estudiante presenta una sanción...` |
| **CP-CU13-03** | $C_3$ | `registro: '219087654'`, `id_sala: 1` | Estudiante tiene sesión activa en `PC-04` | `409 Conflict: El estudiante ya cuenta con una sesión activa en PC-04` |
| **CP-CU13-04** | $C_4$ | `registro: '221045123'`, `id_sala: 1`, `asignacion_automatica: true` | Todas las PC de LAB-01 están en `OCUPADA` | `400 Bad Request: No hay puestos de cómputo disponibles en esta sala` |
| **CP-CU13-05** | $C_5$ | `registro: '221045123'`, `id_sala: 1`, `id_pc: 999` (manual) | PC ID 999 no existe en LAB-01 | `404 Not Found: La computadora seleccionada no existe en este laboratorio` |
| **CP-CU13-06** | $C_6$ | `registro: '221045123'`, `id_sala: 1`, `id_pc: 1` (PC-DOCENTE) | `PC-DOCENTE` tiene `maquina_docente = true` | `400 Bad Request: La estación docente no puede asignarse a sesiones libres` |
| **CP-CU13-07** | $C_7$ | `registro: '221045123'`, `id_sala: 1`, `id_pc: 5` (manual) | PC-05 tiene `estado_actual = 'EN_MANTENIMIENTO'` | `409 Conflict: El equipo acaba de ser asignado o no se encuentra disponible` |
| **CP-CU13-08** | $C_8$ | `registro: '221045123'`, `id_sala: 1`, `asignacion_automatica: true` | PC-02 cambia a `OCUPADA` durante el lock pesimista | `409 Conflict: El puesto de cómputo no se encuentra disponible en este instante` |
| **CP-CU13-09** | $C_9$ | `registro: '221045123'`, `id_sala: 1`, `asignacion_automatica: true` | PC-08 disponible (12h uso, menor desgaste); no está en cola | `201 Created: Puesto PC-08 asignado exitosamente (sesión guardada, WebSocket)` |
| **CP-CU13-10** | $C_{10}$ | `registro: '221045123'`, `id_sala: 1`, `asignacion_automatica: true` | PC-08 disponible; Estudiante tiene registro en `cola_espera_sala` | `201 Created: Asignado, cola actualizada a ATENDIDO con tiempo de espera real` |
| **CP-CU13-11** | $C_{11}$ | `registro: '221045123'`, `id_sala: 1`, `id_pc: 12` (manual) | PC-12 existe, disponible, no docente; sin cola previa | `201 Created: Puesto PC-12 asignado manualmente con éxito` |

---

# CASO DE USO 3 (CU26): INFERENCIA PREDICTIVA Y SIMULACIÓN DE COLAS $M/M/c$ ERLANG-C

* **Módulo:** Módulo 8 - Analítica Predictiva y Modelado Estocástico de Demanda
* **Clase / Módulo Analizado:** `colas_mmc.py` (consumido por FastAPI `prediccion.py`)
* **Archivo:** `citef_ml/math_models/colas_mmc.py`
* **Método Crítico:** `calcular_mmc(...)`

---

## 3.1. Código Fuente Real del Método

```python
def calcular_mmc(
    lambda_llegadas: float,
    mu_servicio: float,
    c_servidores: int,
    tolerancia_espera_min: float = 5.0,
) -> Dict[str, Any]:
    """
    Cálculo estocástico riguroso de Teoría de Colas M/M/c (Erlang-C).

    Parámetros:
        lambda_llegadas: Tasa media de arribos (estudiantes/hora).
        mu_servicio: Tasa media de atención de un puesto (estudiantes/hora).
        c_servidores: Cantidad de puestos de cómputo disponibles.
        tolerancia_espera_min: Tiempo máximo de espera aceptable en cola (minutos).
    """
    if lambda_llegadas <= 0 or mu_servicio <= 0 or c_servidores < 1:
        raise ValueError("lambda y mu deben ser > 0, y c debe ser >= 1.")

    rho = lambda_llegadas / (c_servidores * mu_servicio)
    c_optimo = encontrar_c_optimo(lambda_llegadas, mu_servicio, tolerancia_espera_min)

    # Caso Saturado / Inestable
    if rho >= 1.0:
        puestos_faltantes = max(0, c_optimo - c_servidores)
        recomendacion = (
            f"SISTEMA SATURADO: El factor de utilización (ρ = {rho:.2f}) supera o iguala la "
            f"capacidad total del laboratorio ({c_servidores} puestos). La cola de espera crecerá "
            f"indefinidamente. Se requiere habilitar de inmediato un mínimo de {c_optimo} puestos "
            f"(+{puestos_faltantes} adicionales) para estabilizar la tasa de servicio a un "
            f"nivel seguro (< 80%) y lograr un tiempo de espera inferior a {tolerancia_espera_min:.1f} min."
        )
        return {
            "lambda": round(float(lambda_llegadas), 4),
            "mu": round(float(mu_servicio), 4),
            "c": int(c_servidores),
            "factor_utilizacion_rho": round(float(rho), 4),
            "prob_espera_erlang_c": 1.0,
            "prob_sistema_vacio_p0": 0.0,
            "tiempo_espera_cola_minutos": None,
            "tiempo_espera_cola_horas": None,
            "longitud_cola_estudiantes": None,
            "tiempo_total_sistema_minutos": None,
            "tiempo_total_sistema_horas": None,
            "numero_medio_sistema_l": None,
            "prob_esperar_mas_de_tolerancia": 1.0,
            "tolerancia_espera_min": float(tolerancia_espera_min),
            "estado_sistema": "SATURADO",
            "c_optimo_recomendado": int(c_optimo),
            "recomendacion_puestos": recomendacion,
        }

    # Caso Estable (rho < 1.0)
    metricas = _calcular_metricas_estables(
        lambda_llegadas, mu_servicio, c_servidores, tolerancia_espera_min
    )

    if rho < 0.60:
        estado_sistema = "OPTIMO"
    elif rho < 0.80:
        estado_sistema = "MODERADO"
    elif rho < 0.95:
        estado_sistema = "ALTO"
    else:
        estado_sistema = "CRITICO"

    if c_servidores >= c_optimo:
        recomendacion = (
            f"CAPACIDAD ADECUADA: Con {c_servidores} puestos operativos, la utilización es del "
            f"{rho * 100:.1f}% (estado {estado_sistema}) y el tiempo medio en cola es de "
            f"{metricas['wq_minutos']:.2f} min (tolerancia {tolerancia_espera_min:.1f} min). "
            f"Capacidad mínima recomendada: {c_optimo} puestos."
        )
    else:
        puestos_sugeridos = c_optimo - c_servidores
        recomendacion = (
            f"CAPACIDAD INSUFICIENTE: Aunque el sistema es matemáticamente estable (ρ = {rho:.2f}), "
            f"el tiempo de espera en cola ({metricas['wq_minutos']:.2f} min) o la utilización superan "
            f"los umbrales de servicio óptimo FCEE. Se recomienda elevar la capacidad a {c_optimo} puestos "
            f"(+{puestos_sugeridos} puestos) para mitigar cuellos de botella."
        )

    return {
        "lambda": round(float(lambda_llegadas), 4),
        "mu": round(float(mu_servicio), 4),
        "c": int(c_servidores),
        "factor_utilizacion_rho": round(float(rho), 4),
        "prob_espera_erlang_c": round(float(metricas["pc"]), 4),
        "prob_sistema_vacio_p0": round(float(metricas["p0"]), 4),
        "tiempo_espera_cola_minutos": round(float(metricas["wq_minutos"]), 2),
        "tiempo_espera_cola_horas": round(float(metricas["wq"]), 4),
        "longitud_cola_estudiantes": round(float(metricas["lq"]), 2),
        "tiempo_total_sistema_minutos": round(float(metricas["ws_minutos"]), 2),
        "tiempo_total_sistema_horas": round(float(metricas["ws"]), 4),
        "numero_medio_sistema_l": round(float(metricas["l"]), 2),
        "prob_esperar_mas_de_tolerancia": round(float(metricas["p_espera_mayor_t"]), 4),
        "tolerancia_espera_min": float(tolerancia_espera_min),
        "estado_sistema": estado_sistema,
        "c_optimo_recomendado": int(c_optimo),
        "recomendacion_puestos": recomendacion,
    }
```

---

## 3.2. Especificación para Diagrama de Secuencia UML 2.5 en Enterprise Architect

* **Diagram Type:** Sequence Diagram (`sd CU26_SimulacionColasErlangC`)
* **Lifelines:**
  1. `admin: Actor` (Estereotipo `<<actor>>`)
  2. `analiticaController: AnaliticaController` [NestJS] (Estereotipo `<<boundary>>`)
  3. `analiticaService: AnaliticaService` [NestJS] (Estereotipo `<<control>>`)
  4. `fastApiRouter: APIRouter` [FastAPI :8001] (Estereotipo `<<boundary>>`)
  5. `motorColas: ColasMMC` (Estereotipo `<<control>>`)

### Flujo Cronológico de Mensajes y Fragmentos Combinados

1. `admin -> analiticaController: 1: GET /api/v1/analitica/simulacion-colas(lambda, mu, c, tolerancia)`
2. `analiticaController -> analiticaService: 2: simularColasMmc(params)`
3. `analiticaService -> fastApiRouter: 3: POST http://localhost:8001/api/v1/ml/simular-colas(payload)`
4. `fastApiRouter -> motorColas: 4: calcular_mmc(lambda_llegadas, mu_servicio, c_servidores, tolerancia)`

* **Fragmento Combinado `alt` [Validación de Parámetros Físicos de Entrada]**:
  * Guarda: `[lambda <= 0 || mu <= 0 || c < 1]`
    * `motorColas --> fastApiRouter: 5: raise ValueError("lambda y mu deben ser > 0, y c >= 1")`
    * `fastApiRouter --> analiticaService: 6: 400 Bad Request`
    * `analiticaService --> analiticaController: 7: throw BadRequestException`
    * `analiticaController --> admin: 8: 400 Bad Request`
  * Guarda: `[else: parámetros válidos]`

5. `motorColas -> motorColas: 9: c_optimo = encontrar_c_optimo(lambda, mu, tolerancia)`

* **Fragmento Combinado `alt` [Evaluación de Estabilidad del Sistema (Condición de Saturación)]**:
  * Guarda: `[rho >= 1.0 (Sistema Saturado / Inestable)]`:
    * `motorColas --> fastApiRouter: 10: return dict(estado="SATURADO", rho >= 1, Pc=1.0, Wq=None)`
  * Guarda: `[else: rho < 1.0 (Sistema Estable en Régimen Permanente)]`:
    * `motorColas -> motorColas: 11: _calcular_metricas_estables(lambda, mu, c, tolerancia)` (Cálculo sumatoria $P_0$, Erlang-C $P_c$, $L_q$, $W_q$, $W_s$, $P(W_q > t)$)
    * **Sub-fragmento `alt` [Clasificación de Riesgo por Factor de Utilización]**:
      * Guarda: `[rho < 0.60]` $\rightarrow$ `estado_sistema = "OPTIMO"`
      * Guarda: `[rho < 0.80]` $\rightarrow$ `estado_sistema = "MODERADO"`
      * Guarda: `[rho < 0.95]` $\rightarrow$ `estado_sistema = "ALTO"`
      * Guarda: `[else]` $\rightarrow$ `estado_sistema = "CRITICO"`
    * **Sub-fragmento `alt` [Verificación de Capacidad Instalada frente a Óptima]**:
      * Guarda: `[c_servidores >= c_optimo]` $\rightarrow$ `recomendacion = "CAPACIDAD ADECUADA"`
      * Guarda: `[else]` $\rightarrow$ `recomendacion = "CAPACIDAD INSUFICIENTE (+puestos requeridos)"`
    * `motorColas --> fastApiRouter: 12: return dict(métricas calculadas, estado_sistema, recomendación)`

6. `fastApiRouter --> analiticaService: 13: 200 OK (SimularColasResponse JSON)`
7. `analiticaService --> analiticaController: 14: return resultado`
8. `analiticaController --> admin: 15: 200 OK (Presentación en Dashboard RAMS / Analítica)`

---

## 3.3. Tabla de Nodos y Procesos del Algoritmo

| Paso | Tipo de Sentencia | Código / Acción Representada |
| :---: | :---: | :--- |
| **1** | Entrada / Decisión | `if lambda_llegadas <= 0 or mu_servicio <= 0 or c_servidores < 1` |
| **2** | Retorno / Excepción | `raise ValueError("lambda y mu deben ser > 0, y c debe ser >= 1.")` |
| **3** | Proceso | Cálculo utilización `rho = lambda / (c * mu)` y búsqueda `c_optimo` |
| **4** | Decisión | `if rho >= 1.0` (Condición de saturación divergente) |
| **5** | Retorno Saturado | Generar alerta sobrecupo y `return {... estado: "SATURADO", Pc: 1.0, Wq: None}` |
| **6** | Proceso | Invocación `_calcular_metricas_estables(...)` ($P_0$, $P_c$, $L_q$, $W_q$) |
| **7** | Decisión | `if rho < 0.60` |
| **8** | Proceso | `estado_sistema = "OPTIMO"` |
| **9** | Decisión | `elif rho < 0.80` |
| **10** | Proceso | `estado_sistema = "MODERADO"` |
| **11** | Decisión | `elif rho < 0.95` |
| **12** | Proceso | `estado_sistema = "ALTO"` |
| **13** | Proceso | `estado_sistema = "CRITICO"` |
| **14** | Decisión | `if c_servidores >= c_optimo` |
| **15** | Proceso | `recomendacion = "CAPACIDAD ADECUADA..."` |
| **16** | Proceso | `recomendacion = "CAPACIDAD INSUFICIENTE..."` |
| **17** | Retorno Exitoso | `return { lambda, mu, c, rho, Pc, P0, Wq_min, Lq, Ws, estado, c_optimo, ... }` |

---

## 3.4. Especificación del Grafo de Flujo de Control (CFG)

### Definición de Nodos del Grafo
* **$N_1$**: Entrada y validación parámetros `lambda <= 0 || mu <= 0 || c < 1` (Paso 1)
* **$N_2$**: Excepción `ValueError` (Paso 2) [Terminal fallo]
* **$N_3$**: Cálculo de $\rho$ y búsqueda de $c_{optimo}$; decisión `rho >= 1.0` (Paso 3, 4)
* **$N_4$**: Retorno estructura `SATURADO` (Paso 5) [Terminal saturado]
* **$N_5$**: Ejecución `_calcular_metricas_estables` y evaluación `rho < 0.60` (Paso 6, 7)
* **$N_6$**: Asignación `estado_sistema = "OPTIMO"` (Paso 8)
* **$N_7$**: Evaluación `rho < 0.80` (Paso 9)
* **$N_8$**: Asignación `estado_sistema = "MODERADO"` (Paso 10)
* **$N_9$**: Evaluación `rho < 0.95` (Paso 11)
* **$N_{10}$**: Asignación `estado_sistema = "ALTO"` (Paso 12)
* **$N_{11}$**: Asignación `estado_sistema = "CRITICO"` (Paso 13)
* **$N_{12}$**: Nodo convergente de estado y decisión `c_servidores >= c_optimo` (Paso 14)
* **$N_{13}$**: Generación recomendación `CAPACIDAD ADECUADA` (Paso 15)
* **$N_{14}$**: Generación recomendación `CAPACIDAD INSUFICIENTE` (Paso 16)
* **$N_{15}$**: Retorno estructura completa de métricas M/M/c (Paso 17) [Terminal éxito]

### Lista de Aristas Dirigidas ($A$)
1. $(N_1 \rightarrow N_2)$ [True: parámetros inválidos]
2. $(N_1 \rightarrow N_3)$ [False: parámetros válidos]
3. $(N_3 \rightarrow N_4)$ [True: $\rho \ge 1.0$ (Saturado)]
4. $(N_3 \rightarrow N_5)$ [False: $\rho < 1.0$ (Estable)]
5. $(N_5 \rightarrow N_6)$ [True: $\rho < 0.60$]
6. $(N_5 \rightarrow N_7)$ [False: $\rho \ge 0.60$]
7. $(N_7 \rightarrow N_8)$ [True: $\rho < 0.80$]
8. $(N_7 \rightarrow N_9)$ [False: $\rho \ge 0.80$]
9. $(N_9 \rightarrow N_{10})$ [True: $\rho < 0.95$]
10. $(N_9 \rightarrow N_{11})$ [False: $\rho \ge 0.95$]
11. $(N_6 \rightarrow N_{12})$ [Convergencia estado ÓPTIMO]
12. $(N_8 \rightarrow N_{12})$ [Convergencia estado MODERADO]
13. $(N_{10} \rightarrow N_{12})$ [Convergencia estado ALTO]
14. $(N_{11} \rightarrow N_{12})$ [Convergencia estado CRÍTICO]
15. $(N_{12} \rightarrow N_{13})$ [True: $c \ge c_{optimo}$]
16. $(N_{12} \rightarrow N_{14})$ [False: $c < c_{optimo}$]
17. $(N_{13} \rightarrow N_{15})$ [Ensamblaje respuesta adecuada]
18. $(N_{14} \rightarrow N_{15})$ [Ensamblaje respuesta insuficiente]

* **Total de Nodos ($N$):** 15
* **Total de Aristas ($A$):** 18 (unificando salidas a un sumidero $N_F$, $N = 16$ y $A = 21$).

### Cálculo de Complejidad Ciclomática $V(G)$
1. **Por Nodos Predicado ($P$):**
   * Predicados: $N_1, N_3, N_5, N_7, N_9, N_{12} \implies P = 6$.
   * $$V(G) = P + 1 = 6 + 1 = \mathbf{7}$$
2. **Por Aristas y Nodos (con sumidero $N_F$):**
   * Nodos: $15 + 1 = 16$.
   * Aristas hacia $N_F$: $N_2, N_4, N_{15} \rightarrow N_F$ (3 aristas) $+ 18 = 21$ aristas.
   * $$V(G) = A - N + 2 = 21 - 16 + 2 = \mathbf{7}$$
3. **Por Regiones Encerradas ($R$):**
   * 6 regiones acotadas $+ 1$ región abierta infinita $\implies R = \mathbf{7}$.

### Matriz de Conexiones ($15 \times 15$)
```
      N1 N2 N3 N4 N5 N6 N7 N8 N9 N10 N11 N12 N13 N14 N15
N1  [  0, 1, 1, 0, 0, 0, 0, 0, 0,  0,  0,  0,  0,  0,  0 ]
N2  [  0, 0, 0, 0, 0, 0, 0, 0, 0,  0,  0,  0,  0,  0,  0 ]
N3  [  0, 0, 0, 1, 1, 0, 0, 0, 0,  0,  0,  0,  0,  0,  0 ]
N4  [  0, 0, 0, 0, 0, 0, 0, 0, 0,  0,  0,  0,  0,  0,  0 ]
N5  [  0, 0, 0, 0, 0, 1, 1, 0, 0,  0,  0,  0,  0,  0,  0 ]
N6  [  0, 0, 0, 0, 0, 0, 0, 0, 0,  0,  0,  1,  0,  0,  0 ]
N7  [  0, 0, 0, 0, 0, 0, 0, 1, 1,  0,  0,  0,  0,  0,  0 ]
N8  [  0, 0, 0, 0, 0, 0, 0, 0, 0,  0,  0,  1,  0,  0,  0 ]
N9  [  0, 0, 0, 0, 0, 0, 0, 0, 0,  1,  1,  0,  0,  0,  0 ]
N10 [  0, 0, 0, 0, 0, 0, 0, 0, 0,  0,  0,  1,  0,  0,  0 ]
N11 [  0, 0, 0, 0, 0, 0, 0, 0, 0,  0,  0,  1,  0,  0,  0 ]
N12 [  0, 0, 0, 0, 0, 0, 0, 0, 0,  0,  0,  0,  1,  1,  0 ]
N13 [  0, 0, 0, 0, 0, 0, 0, 0, 0,  0,  0,  0,  0,  0,  1 ]
N14 [  0, 0, 0, 0, 0, 0, 0, 0, 0,  0,  0,  0,  0,  0,  1 ]
N15 [  0, 0, 0, 0, 0, 0, 0, 0, 0,  0,  0,  0,  0,  0,  0 ]
```

### Caminos Básicos Independientes ($C_1 \dots C_7$)
* **$C_1$**: $N_1 \rightarrow N_2$
* **$C_2$**: $N_1 \rightarrow N_3 \rightarrow N_4$
* **$C_3$**: $N_1 \rightarrow N_3 \rightarrow N_5 \rightarrow N_6 \rightarrow N_{12} \rightarrow N_{13} \rightarrow N_{15}$
* **$C_4$**: $N_1 \rightarrow N_3 \rightarrow N_5 \rightarrow N_7 \rightarrow N_8 \rightarrow N_{12} \rightarrow N_{13} \rightarrow N_{15}$
* **$C_5$**: $N_1 \rightarrow N_3 \rightarrow N_5 \rightarrow N_7 \rightarrow N_9 \rightarrow N_{10} \rightarrow N_{12} \rightarrow N_{14} \rightarrow N_{15}$
* **$C_6$**: $N_1 \rightarrow N_3 \rightarrow N_5 \rightarrow N_7 \rightarrow N_9 \rightarrow N_{11} \rightarrow N_{12} \rightarrow N_{14} \rightarrow N_{15}$
* **$C_7$**: $N_1 \rightarrow N_3 \rightarrow N_5 \rightarrow N_6 \rightarrow N_{12} \rightarrow N_{14} \rightarrow N_{15}$

### Diseño de Casos de Prueba con Datos Reales CITEF

| ID Caso | Camino | Parámetros de Entrada | Condición Matemática Evaluada | Salida Esperada |
| :--- | :---: | :--- | :--- | :--- |
| **CP-CU26-01** | $C_1$ | `lambda: -5.0`, `mu: 1.0`, `c: 20` | `lambda <= 0` | `ValueError: lambda y mu deben ser > 0, y c debe ser >= 1.` |
| **CP-CU26-02** | $C_2$ | `lambda: 25.0`, `mu: 1.0`, `c: 20` | $\rho = \frac{25}{20 \cdot 1} = 1.25 \ge 1.0$ (Saturado) | `200 OK: { estado_sistema: "SATURADO", rho: 1.25, Pc: 1.0, Wq: null, c_optimo: 32 }` |
| **CP-CU26-03** | $C_3$ | `lambda: 10.0`, `mu: 1.0`, `c: 20`, `tol: 5.0` | $\rho = \frac{10}{20} = 0.50 < 0.60$; $c(20) \ge c_{opt}(13)$ | `200 OK: { estado: "OPTIMO", rho: 0.50, Pc: 0.036, Wq_min: 0.22, recomendacion: "CAPACIDAD ADECUADA" }` |
| **CP-CU26-04** | $C_4$ | `lambda: 14.5`, `mu: 1.0`, `c: 20`, `tol: 5.0` | $\rho = \frac{14.5}{20} = 0.725 < 0.80$; $c(20) \ge c_{opt}(19)$ | `200 OK: { estado: "MODERADO", rho: 0.725, Pc: 0.174, Wq_min: 1.89, recomendacion: "CAPACIDAD ADECUADA" }` |
| **CP-CU26-05** | $C_5$ | `lambda: 17.5`, `mu: 1.0`, `c: 20`, `tol: 5.0` | $\rho = \frac{17.5}{20} = 0.875 < 0.95$; $c(20) < c_{opt}(23)$ | `200 OK: { estado: "ALTO", rho: 0.875, Pc: 0.428, Wq_min: 10.27, recomendacion: "CAPACIDAD INSUFICIENTE (+3 puestos)" }` |
| **CP-CU26-06** | $C_6$ | `lambda: 19.5`, `mu: 1.0`, `c: 20`, `tol: 5.0` | $\rho = \frac{19.5}{20} = 0.975 \ge 0.95$; $c(20) < c_{opt}(26)$ | `200 OK: { estado: "CRITICO", rho: 0.975, Pc: 0.791, Wq_min: 94.92, recomendacion: "CAPACIDAD INSUFICIENTE (+6 puestos)" }` |
| **CP-CU26-07** | $C_7$ | `lambda: 10.0`, `mu: 1.0`, `c: 12`, `tol: 1.0` | $\rho = \frac{10}{12} = 0.833$ (tol baja: $c_{opt} = 14$); $c < c_{opt}$ | `200 OK: { estado: "ALTO", rho: 0.833, Wq_min: 2.12 > 1.0 min, recomendacion: "CAPACIDAD INSUFICIENTE (+2 puestos)" }` |

---

## 4. GUÍA RÁPIDA DE IMPORTACIÓN Y MODELADO EN ENTERPRISE ARCHITECT

Para diagramar formalmente estos tres casos en Enterprise Architect (v15 o v16):

1. **Crear Diagrama de Secuencia**:
   * En el *Project Browser*, clic derecho en el paquete `CU18` / `CU13` / `CU26` $\rightarrow$ **Add Diagram...** $\rightarrow$ Seleccionar **UML Behavioral** $\rightarrow$ **Sequence**.
2. **Crear Lifelines con Estereotipos**:
   * Arrastrar elementos desde la Toolbox:
     * Para usuarios: `Actor` (`<<actor>>`).
     * Para Controladores o API: `Boundary` (`<<boundary>>`).
     * Para Servicios o Lógica de Colas: `Control` (`<<control>>`).
     * Para Repositorios TypeORM o Tablas: `Entity` (`<<entity>>`).
3. **Agregar Mensajes Síncronos y Retornos**:
   * Seleccionar `Message` en la Toolbox: arrastrar de Lifeline origen a destino.
   * Clic derecho en el mensaje $\rightarrow$ **Properties** $\rightarrow$ Asignar número cronológico y nombre de la operación (`validarDisponibilidad()`, `asignarEquipo()`, `calcular_mmc()`).
   * Para respuestas, usar `Return Message` (flecha punteada).
4. **Agregar Fragmentos Combinados (`CombinedFragment`)**:
   * Arrastrar `CombinedFragment` desde la Toolbox sobre el área de los mensajes condicionales.
   * Clic derecho $\rightarrow$ **Properties** $\rightarrow$ Cambiar `Interaction Operator` a **`alt`** (alternativas), **`opt`** (opcional) o **`loop`** (bucle).
   * En la pestaña **Operands**, crear las particiones y escribir la guarda entre corchetes, por ejemplo: `[sala == null]` y `[else]`.
