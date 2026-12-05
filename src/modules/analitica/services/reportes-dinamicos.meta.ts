/**
 * Definición declarativa y segura (whitelist estricta) de tablas, joins,
 * atributos seleccionables y filtros disponibles para Reportes Dinámicos.
 */

export interface AtributoDinamicoMeta {
  clave: string;
  etiqueta: string;
  sqlExpr: string;
  tipo: 'text' | 'number' | 'date' | 'datetime' | 'boolean';
  porDefecto: boolean;
}

export interface TablaDinamicaMeta {
  clave: string;
  nombre: string;
  tablaFisica: string;
  alias: string;
  joinsSql: string;
  whereBase?: string;
  campoFechaSql?: string;
  esFechaTimestamp?: boolean;
  campoSalaSql?: string;
  campoEstadoSql?: string;
  estadosDisponibles: string[];
  campoTipoSql?: string;
  etiquetaTipo?: string;
  tiposDisponibles: string[];
  camposBusquedaSql: string[];
  ordenPorDefecto: string;
  atributos: AtributoDinamicoMeta[];
}

export const TABLAS_DINAMICAS_META: Record<string, TablaDinamicaMeta> = {
  reservas: {
    clave: 'reservas',
    nombre: 'Reservas Académicas de Salas',
    tablaFisica: 'reserva_sala',
    alias: 'r',
    joinsSql: `
      LEFT JOIN laboratorio_sala s ON s.id_sala = r.id_sala
      LEFT JOIN docente d ON d.codigo = r.codigo_docente
      LEFT JOIN usuario ud ON ud.id_usuario = d.id_usuario
      LEFT JOIN materia m ON m.id_materia = r.id_materia
    `,
    campoFechaSql: 'r.fecha_reserva',
    esFechaTimestamp: false,
    campoSalaSql: 'r.id_sala',
    campoEstadoSql: 'r.estado',
    estadosDisponibles: [
      'PENDIENTE',
      'APROBADA',
      'EN_CURSO',
      'RECHAZADA',
      'CANCELADA',
      'FINALIZADA',
    ],
    campoTipoSql: 'r.tipo_reserva',
    etiquetaTipo: 'Tipo de Reserva',
    tiposDisponibles: ['CLASE', 'EXAMEN'],
    camposBusquedaSql: [
      'r.tema_practica',
      'r.codigo_docente',
      'ud.nombres',
      'ud.apellidos',
      'm.nombre',
      'm.sigla',
      's.codigo_sala',
      's.nombre',
    ],
    ordenPorDefecto: 'fecha_reserva',
    atributos: [
      { clave: 'id_reserva', etiqueta: 'ID Reserva', sqlExpr: 'r.id_reserva', tipo: 'number', porDefecto: true },
      { clave: 'fecha_reserva', etiqueta: 'Fecha Reserva', sqlExpr: 'r.fecha_reserva::text', tipo: 'date', porDefecto: true },
      { clave: 'hora_inicio', etiqueta: 'Hora Inicio', sqlExpr: 'r.hora_inicio::text', tipo: 'text', porDefecto: true },
      { clave: 'hora_fin', etiqueta: 'Hora Fin', sqlExpr: 'r.hora_fin::text', tipo: 'text', porDefecto: true },
      { clave: 'sala', etiqueta: 'Laboratorio', sqlExpr: "COALESCE(s.codigo_sala || ' - ' || s.nombre, 'Sala #' || r.id_sala)", tipo: 'text', porDefecto: true },
      { clave: 'docente', etiqueta: 'Docente', sqlExpr: "COALESCE(NULLIF(TRIM(ud.nombres || ' ' || ud.apellidos), ''), r.codigo_docente)", tipo: 'text', porDefecto: true },
      { clave: 'materia', etiqueta: 'Materia', sqlExpr: "COALESCE(m.sigla || ' - ' || m.nombre, 'Materia #' || r.id_materia)", tipo: 'text', porDefecto: true },
      { clave: 'tema_practica', etiqueta: 'Tema de Práctica', sqlExpr: 'r.tema_practica', tipo: 'text', porDefecto: false },
      { clave: 'cant_estimada_alumnos', etiqueta: 'Alumnos Estimados', sqlExpr: 'r.cant_estimada_alumnos', tipo: 'number', porDefecto: true },
      { clave: 'tipo_reserva', etiqueta: 'Tipo', sqlExpr: 'r.tipo_reserva', tipo: 'text', porDefecto: true },
      { clave: 'estado', etiqueta: 'Estado', sqlExpr: 'r.estado', tipo: 'text', porDefecto: true },
      { clave: 'creado_en', etiqueta: 'Fecha Solicitud', sqlExpr: 'r.creado_en', tipo: 'datetime', porDefecto: false },
    ],
  },

  sesiones: {
    clave: 'sesiones',
    nombre: 'Asistencias y Ocupación de Estudiantes',
    tablaFisica: 'asignacion_sesion',
    alias: 'a',
    joinsSql: `
      LEFT JOIN computadora c ON c.id_computadora = a.id_computadora
      LEFT JOIN laboratorio_sala s ON s.id_sala = c.id_sala
      LEFT JOIN estudiante e ON e.registro = a.registro_estudiante
      LEFT JOIN carrera car ON car.id_carrera = e.id_carrera
      LEFT JOIN motivo_uso mo ON mo.id_motivo = a.id_motivo
      LEFT JOIN usuario ua ON ua.id_usuario = a.id_usuario_auxiliar
    `,
    campoFechaSql: 'a.fecha_hora_inicio',
    esFechaTimestamp: true,
    campoSalaSql: 'c.id_sala',
    campoEstadoSql: 'a.estado',
    estadosDisponibles: ['EN_CURSO', 'CONCLUIDA', 'CANCELADA'],
    campoTipoSql: 'mo.tipo',
    etiquetaTipo: 'Tipo de Motivo',
    tiposDisponibles: ['ACADEMICO', 'LIBRE', 'ADMINISTRATIVO'],
    camposBusquedaSql: [
      'a.registro_estudiante',
      'e.nombres',
      'e.apellidos',
      'car.nombre',
      'c.codigo_equipo',
      's.codigo_sala',
    ],
    ordenPorDefecto: 'fecha_hora_inicio',
    atributos: [
      { clave: 'id_asignacion', etiqueta: 'ID Sesión', sqlExpr: 'a.id_asignacion', tipo: 'number', porDefecto: true },
      { clave: 'fecha_hora_inicio', etiqueta: 'Hora Ingreso', sqlExpr: 'a.fecha_hora_inicio', tipo: 'datetime', porDefecto: true },
      { clave: 'fecha_hora_fin', etiqueta: 'Hora Salida', sqlExpr: 'a.fecha_hora_fin', tipo: 'datetime', porDefecto: false },
      { clave: 'minutos_permanencia', etiqueta: 'Permanencia (min)', sqlExpr: 'a.minutos_permanencia', tipo: 'number', porDefecto: true },
      { clave: 'registro_estudiante', etiqueta: 'RU Estudiante', sqlExpr: 'a.registro_estudiante', tipo: 'text', porDefecto: true },
      { clave: 'estudiante', etiqueta: 'Estudiante', sqlExpr: "COALESCE(e.nombres || ' ' || e.apellidos, a.registro_estudiante)", tipo: 'text', porDefecto: true },
      { clave: 'carrera', etiqueta: 'Carrera', sqlExpr: 'car.nombre', tipo: 'text', porDefecto: true },
      { clave: 'equipo', etiqueta: 'Equipo', sqlExpr: 'c.codigo_equipo', tipo: 'text', porDefecto: true },
      { clave: 'sala', etiqueta: 'Laboratorio', sqlExpr: "COALESCE(s.codigo_sala || ' - ' || s.nombre, '')", tipo: 'text', porDefecto: true },
      { clave: 'motivo', etiqueta: 'Motivo de Uso', sqlExpr: 'mo.descrip', tipo: 'text', porDefecto: false },
      { clave: 'auxiliar', etiqueta: 'Auxiliar Operador', sqlExpr: "COALESCE(ua.nombres || ' ' || ua.apellidos, '')", tipo: 'text', porDefecto: false },
      { clave: 'asignacion_automatica', etiqueta: 'Balanceo Auto', sqlExpr: 'a.asignacion_automatica', tipo: 'boolean', porDefecto: false },
      { clave: 'estado', etiqueta: 'Estado', sqlExpr: 'a.estado', tipo: 'text', porDefecto: true },
    ],
  },

  computadoras: {
    clave: 'computadoras',
    nombre: 'Parque Computacional e Infraestructura',
    tablaFisica: 'computadora',
    alias: 'c',
    joinsSql: `LEFT JOIN laboratorio_sala s ON s.id_sala = c.id_sala`,
    whereBase: 'c.activo = true',
    campoSalaSql: 'c.id_sala',
    campoEstadoSql: 'c.estado_actual',
    estadosDisponibles: [
      'DISPONIBLE',
      'OCUPADA',
      'RESERVADA',
      'EN_CLASE',
      'EN_MANTENIMIENTO',
    ],
    tiposDisponibles: [],
    camposBusquedaSql: ['c.codigo_equipo', 's.codigo_sala', 's.nombre', 'c.ip_red'],
    ordenPorDefecto: 'codigo_equipo',
    atributos: [
      { clave: 'id_computadora', etiqueta: 'ID Equipo', sqlExpr: 'c.id_computadora', tipo: 'number', porDefecto: false },
      { clave: 'codigo_equipo', etiqueta: 'Código Equipo', sqlExpr: 'c.codigo_equipo', tipo: 'text', porDefecto: true },
      { clave: 'sala', etiqueta: 'Laboratorio', sqlExpr: "COALESCE(s.codigo_sala || ' - ' || s.nombre, '')", tipo: 'text', porDefecto: true },
      { clave: 'posicion_fila', etiqueta: 'Fila', sqlExpr: 'c.posicion_fila', tipo: 'number', porDefecto: true },
      { clave: 'posicion_columna', etiqueta: 'Columna', sqlExpr: 'c.posicion_columna', tipo: 'number', porDefecto: true },
      { clave: 'estado_actual', etiqueta: 'Estado Actual', sqlExpr: 'c.estado_actual', tipo: 'text', porDefecto: true },
      { clave: 'horas_uso_acumuladas', etiqueta: 'Horas Uso Acumuladas', sqlExpr: 'c.horas_uso_acumuladas', tipo: 'number', porDefecto: true },
      { clave: 'maquina_docente', etiqueta: 'Equipo Docente', sqlExpr: 'c.maquina_docente', tipo: 'boolean', porDefecto: false },
      { clave: 'ip_red', etiqueta: 'IP Red', sqlExpr: 'c.ip_red', tipo: 'text', porDefecto: false },
      { clave: 'mac_address', etiqueta: 'MAC Address', sqlExpr: 'c.mac_address', tipo: 'text', porDefecto: false },
    ],
  },

  averias: {
    clave: 'averias',
    nombre: 'Averías e Incidencias Técnicas',
    tablaFisica: 'averia_equipo',
    alias: 'av',
    joinsSql: `
      LEFT JOIN computadora c ON c.id_computadora = av.id_computadora
      LEFT JOIN laboratorio_sala s ON s.id_sala = av.id_sala
      LEFT JOIN usuario ur ON ur.id_usuario = av.id_usuario_reporta
    `,
    campoFechaSql: 'av.fecha_reporte',
    esFechaTimestamp: true,
    campoSalaSql: 'av.id_sala',
    campoEstadoSql: 'av.estado',
    estadosDisponibles: [
      'PENDIENTE_REVISION',
      'EN_TALLER',
      'REPARADO',
      'DESCARTADO',
    ],
    campoTipoSql: 'av.gravedad',
    etiquetaTipo: 'Gravedad',
    tiposDisponibles: ['BAJA', 'MEDIA', 'CRITICA'],
    camposBusquedaSql: [
      'c.codigo_equipo',
      'av.descrip_falla',
      'av.solucion_tecnica',
      's.codigo_sala',
    ],
    ordenPorDefecto: 'fecha_reporte',
    atributos: [
      { clave: 'id_averia', etiqueta: 'ID Avería', sqlExpr: 'av.id_averia', tipo: 'number', porDefecto: true },
      { clave: 'fecha_reporte', etiqueta: 'Fecha Reporte', sqlExpr: 'av.fecha_reporte', tipo: 'datetime', porDefecto: true },
      { clave: 'sala', etiqueta: 'Laboratorio', sqlExpr: "COALESCE(s.codigo_sala || ' - ' || s.nombre, '')", tipo: 'text', porDefecto: true },
      { clave: 'equipo', etiqueta: 'Equipo', sqlExpr: 'c.codigo_equipo', tipo: 'text', porDefecto: true },
      { clave: 'tipo_falla', etiqueta: 'Tipo Falla', sqlExpr: 'av.tipo_falla', tipo: 'text', porDefecto: true },
      { clave: 'gravedad', etiqueta: 'Gravedad', sqlExpr: 'av.gravedad', tipo: 'text', porDefecto: true },
      { clave: 'descrip_falla', etiqueta: 'Descripción', sqlExpr: 'av.descrip_falla', tipo: 'text', porDefecto: true },
      { clave: 'estado', etiqueta: 'Estado', sqlExpr: 'av.estado', tipo: 'text', porDefecto: true },
      { clave: 'solucion_tecnica', etiqueta: 'Solución Técnica', sqlExpr: 'av.solucion_tecnica', tipo: 'text', porDefecto: false },
      { clave: 'fecha_solucion', etiqueta: 'Fecha Solución', sqlExpr: 'av.fecha_solucion', tipo: 'datetime', porDefecto: false },
      { clave: 'reportado_por', etiqueta: 'Reportado Por', sqlExpr: "COALESCE(ur.nombres || ' ' || ur.apellidos, '')", tipo: 'text', porDefecto: false },
      { clave: 'ultimo_estudiante', etiqueta: 'Último Estudiante (RU)', sqlExpr: 'av.registro_ultimo_estudiante', tipo: 'text', porDefecto: false },
    ],
  },

  mantenimiento: {
    clave: 'mantenimiento',
    nombre: 'Órdenes de Taller y Mantenimiento',
    tablaFisica: 'mantenimiento_taller',
    alias: 'mt',
    joinsSql: `
      LEFT JOIN computadora c ON c.id_computadora = mt.id_computadora
      LEFT JOIN laboratorio_sala s ON s.id_sala = c.id_sala
      LEFT JOIN usuario ut ON ut.id_usuario = mt.id_usuario_tecnico
    `,
    campoFechaSql: 'mt.fecha_hora_ingreso',
    esFechaTimestamp: true,
    campoSalaSql: 'c.id_sala',
    campoEstadoSql: 'mt.estado',
    estadosDisponibles: [
      'PENDIENTE_TALLER',
      'EN_REPARACION',
      'REPARADO_EN_TALLER',
      'RETORNADO_A_SALA',
      'BAJA_DEFINITIVA',
    ],
    campoTipoSql: 'mt.prioridad',
    etiquetaTipo: 'Prioridad',
    tiposDisponibles: ['BAJA', 'MEDIA', 'ALTA', 'CRITICA'],
    camposBusquedaSql: [
      'c.codigo_equipo',
      'mt.descripcion_problema',
      'mt.diagnostico_tecnico',
      'mt.solucion_aplicada',
      'ut.nombres',
    ],
    ordenPorDefecto: 'fecha_hora_ingreso',
    atributos: [
      { clave: 'id_mantenimiento', etiqueta: 'ID Orden', sqlExpr: 'mt.id_mantenimiento', tipo: 'number', porDefecto: true },
      { clave: 'fecha_hora_ingreso', etiqueta: 'Ingreso Taller', sqlExpr: 'mt.fecha_hora_ingreso', tipo: 'datetime', porDefecto: true },
      { clave: 'equipo', etiqueta: 'Equipo', sqlExpr: 'c.codigo_equipo', tipo: 'text', porDefecto: true },
      { clave: 'sala', etiqueta: 'Laboratorio', sqlExpr: "COALESCE(s.codigo_sala || ' - ' || s.nombre, '')", tipo: 'text', porDefecto: true },
      { clave: 'tipo_mantenimiento', etiqueta: 'Tipo', sqlExpr: 'mt.tipo_mantenimiento', tipo: 'text', porDefecto: false },
      { clave: 'prioridad', etiqueta: 'Prioridad', sqlExpr: 'mt.prioridad', tipo: 'text', porDefecto: true },
      { clave: 'estado', etiqueta: 'Estado', sqlExpr: 'mt.estado', tipo: 'text', porDefecto: true },
      { clave: 'tecnico', etiqueta: 'Técnico Asignado', sqlExpr: "COALESCE(ut.nombres || ' ' || ut.apellidos, 'Sin asignar')", tipo: 'text', porDefecto: true },
      { clave: 'diagnostico_tecnico', etiqueta: 'Diagnóstico', sqlExpr: 'mt.diagnostico_tecnico', tipo: 'text', porDefecto: false },
      { clave: 'solucion_aplicada', etiqueta: 'Solución Aplicada', sqlExpr: 'mt.solucion_aplicada', tipo: 'text', porDefecto: true },
      { clave: 'repuestos_utilizados', etiqueta: 'Repuestos', sqlExpr: 'mt.repuestos_utilizados', tipo: 'text', porDefecto: false },
      { clave: 'duracion_taller_horas', etiqueta: 'Duración (hrs)', sqlExpr: 'mt.duracion_taller_horas', tipo: 'number', porDefecto: true },
      { clave: 'costo_reparacion', etiqueta: 'Costo (Bs.)', sqlExpr: 'mt.costo_reparacion', tipo: 'number', porDefecto: false },
    ],
  },

  jornadas: {
    clave: 'jornadas',
    nombre: 'Guardias y Turnos de Auxiliares',
    tablaFisica: 'jornada_turno',
    alias: 'jt',
    joinsSql: `
      LEFT JOIN laboratorio_sala s ON s.id_sala = jt.id_sala
      LEFT JOIN usuario ux ON ux.id_usuario = jt.id_usuario_auxiliar
    `,
    campoFechaSql: 'jt.fecha',
    esFechaTimestamp: false,
    campoSalaSql: 'jt.id_sala',
    campoEstadoSql: 'jt.estado',
    estadosDisponibles: [
      'EN_CURSO',
      'CERRADO_NORMAL',
      'CERRADO_CON_NOVEDADES',
      'RELEVADO',
    ],
    tiposDisponibles: [],
    camposBusquedaSql: ['ux.nombres', 'ux.apellidos', 's.codigo_sala', 'jt.obs_cierre'],
    ordenPorDefecto: 'fecha',
    atributos: [
      { clave: 'id_jornada', etiqueta: 'ID Guardia', sqlExpr: 'jt.id_jornada', tipo: 'number', porDefecto: true },
      { clave: 'fecha', etiqueta: 'Fecha', sqlExpr: 'jt.fecha::text', tipo: 'date', porDefecto: true },
      { clave: 'sala', etiqueta: 'Laboratorio', sqlExpr: "COALESCE(s.codigo_sala || ' - ' || s.nombre, '')", tipo: 'text', porDefecto: true },
      { clave: 'auxiliar', etiqueta: 'Auxiliar', sqlExpr: "COALESCE(ux.nombres || ' ' || ux.apellidos, '')", tipo: 'text', porDefecto: true },
      { clave: 'hora_apertura', etiqueta: 'Hora Apertura', sqlExpr: 'jt.hora_apertura', tipo: 'datetime', porDefecto: true },
      { clave: 'hora_cierre', etiqueta: 'Hora Cierre', sqlExpr: 'jt.hora_cierre', tipo: 'datetime', porDefecto: true },
      { clave: 'cant_estudiantes_atendidos', etiqueta: 'Estudiantes Atendidos', sqlExpr: 'jt.cant_estudiantes_atendidos', tipo: 'number', porDefecto: true },
      { clave: 'cant_averias_reportadas', etiqueta: 'Averías', sqlExpr: 'jt.cant_averias_reportadas', tipo: 'number', porDefecto: false },
      { clave: 'cant_objetos_custodiados', etiqueta: 'Objetos Custodia', sqlExpr: 'jt.cant_objetos_custodiados', tipo: 'number', porDefecto: false },
      { clave: 'estado', etiqueta: 'Estado', sqlExpr: 'jt.estado', tipo: 'text', porDefecto: true },
      { clave: 'obs_cierre', etiqueta: 'Observaciones Cierre', sqlExpr: 'jt.obs_cierre', tipo: 'text', porDefecto: false },
    ],
  },

  objetos: {
    clave: 'objetos',
    nombre: 'Objetos Extraviados',
    tablaFisica: 'objeto_extraviado',
    alias: 'oe',
    joinsSql: `LEFT JOIN laboratorio_sala s ON s.id_sala = oe.id_sala`,
    campoFechaSql: 'oe.fecha_hora_hallazgo',
    esFechaTimestamp: true,
    campoSalaSql: 'oe.id_sala',
    campoEstadoSql: 'oe.estado',
    estadosDisponibles: ['BAJO_CUSTODIA', 'DEVUELTO', 'DONADO_ARCHIVO'],
    campoTipoSql: 'oe.categoria',
    etiquetaTipo: 'Categoría',
    tiposDisponibles: [
      'ELECTRONICA',
      'DOCUMENTO',
      'PRENDA',
      'MATERIAL_ESTUDIO',
      'OTRO',
    ],
    camposBusquedaSql: [
      'oe.descrip_detallada',
      'oe.lugar_exacto',
      'oe.nombre_estudiante_receptor',
      's.codigo_sala',
    ],
    ordenPorDefecto: 'fecha_hora_hallazgo',
    atributos: [
      { clave: 'id_objeto', etiqueta: 'ID Objeto', sqlExpr: 'oe.id_objeto', tipo: 'number', porDefecto: true },
      { clave: 'fecha_hora_hallazgo', etiqueta: 'Fecha Hallazgo', sqlExpr: 'oe.fecha_hora_hallazgo', tipo: 'datetime', porDefecto: true },
      { clave: 'sala', etiqueta: 'Laboratorio', sqlExpr: "COALESCE(s.codigo_sala || ' - ' || s.nombre, '')", tipo: 'text', porDefecto: true },
      { clave: 'categoria', etiqueta: 'Categoría', sqlExpr: 'oe.categoria', tipo: 'text', porDefecto: true },
      { clave: 'descrip_detallada', etiqueta: 'Descripción', sqlExpr: 'oe.descrip_detallada', tipo: 'text', porDefecto: true },
      { clave: 'lugar_exacto', etiqueta: 'Lugar Exacto', sqlExpr: 'oe.lugar_exacto', tipo: 'text', porDefecto: false },
      { clave: 'estado', etiqueta: 'Estado Custodia', sqlExpr: 'oe.estado', tipo: 'text', porDefecto: true },
      { clave: 'registro_estudiante_receptor', etiqueta: 'RU Receptor', sqlExpr: 'oe.registro_estudiante_receptor', tipo: 'text', porDefecto: false },
      { clave: 'nombre_estudiante_receptor', etiqueta: 'Nombre Receptor', sqlExpr: 'oe.nombre_estudiante_receptor', tipo: 'text', porDefecto: true },
      { clave: 'fecha_hora_devolucion', etiqueta: 'Fecha Devolución', sqlExpr: 'oe.fecha_hora_devolucion', tipo: 'datetime', porDefecto: false },
    ],
  },

  auditoria: {
    clave: 'auditoria',
    nombre: 'Bitácora de Auditoría Forense',
    tablaFisica: 'bitacora_auditoria',
    alias: 'ba',
    joinsSql: '',
    campoFechaSql: 'ba.fecha_hora',
    esFechaTimestamp: true,
    campoEstadoSql: 'ba.accion',
    estadosDisponibles: [
      'LOGIN',
      'INSERT',
      'UPDATE',
      'CAMBIO_ESTADO',
      'EXPORTAR_REPORTE_EXCEL',
      'EXPORTAR_REPORTE_PDF',
      'EJECUTAR_PREDICCION_DEMANDA_ML',
      'EJECUTAR_SIMULACION_COLAS_MMC',
    ],
    tiposDisponibles: [],
    camposBusquedaSql: [
      'ba.correo_usuario',
      'ba.accion',
      'ba.tabla_afectada',
      'ba.ip_cliente',
    ],
    ordenPorDefecto: 'fecha_hora',
    atributos: [
      { clave: 'id_auditoria', etiqueta: 'ID Auditoría', sqlExpr: 'ba.id_auditoria', tipo: 'number', porDefecto: true },
      { clave: 'fecha_hora', etiqueta: 'Fecha y Hora', sqlExpr: 'ba.fecha_hora', tipo: 'datetime', porDefecto: true },
      { clave: 'correo_usuario', etiqueta: 'Usuario / Correo', sqlExpr: 'ba.correo_usuario', tipo: 'text', porDefecto: true },
      { clave: 'accion', etiqueta: 'Acción', sqlExpr: 'ba.accion', tipo: 'text', porDefecto: true },
      { clave: 'tabla_afectada', etiqueta: 'Tabla Afectada', sqlExpr: 'ba.tabla_afectada', tipo: 'text', porDefecto: true },
      { clave: 'id_registro_afectado', etiqueta: 'ID Registro', sqlExpr: 'ba.id_registro_afectado', tipo: 'text', porDefecto: false },
      { clave: 'ip_cliente', etiqueta: 'IP Cliente', sqlExpr: 'ba.ip_cliente', tipo: 'text', porDefecto: true },
    ],
  },

  rams: {
    clave: 'rams',
    nombre: 'Indicadores RAMS (IEEE 762)',
    tablaFisica: 'indicador_confiabilidad_rams',
    alias: 'ir',
    joinsSql: `
      LEFT JOIN computadora c ON c.id_computadora = ir.id_computadora
      LEFT JOIN laboratorio_sala s ON s.id_sala = ir.id_sala
    `,
    campoSalaSql: 'ir.id_sala',
    estadosDisponibles: [],
    tiposDisponibles: [],
    camposBusquedaSql: ['c.codigo_equipo', 's.codigo_sala', 's.nombre'],
    ordenPorDefecto: 'disponibilidad_operativa_a',
    atributos: [
      { clave: 'id_indicador', etiqueta: 'ID Indicador', sqlExpr: 'ir.id_indicador', tipo: 'number', porDefecto: false },
      { clave: 'periodo_mes', etiqueta: 'Mes', sqlExpr: 'ir.periodo_mes', tipo: 'number', porDefecto: true },
      { clave: 'periodo_anio', etiqueta: 'Año', sqlExpr: 'ir.periodo_anio', tipo: 'number', porDefecto: true },
      { clave: 'sala', etiqueta: 'Laboratorio', sqlExpr: "COALESCE(s.codigo_sala || ' - ' || s.nombre, '')", tipo: 'text', porDefecto: true },
      { clave: 'equipo', etiqueta: 'Equipo', sqlExpr: 'c.codigo_equipo', tipo: 'text', porDefecto: true },
      { clave: 'cant_fallas_registradas', etiqueta: 'Fallas', sqlExpr: 'ir.cant_fallas_registradas', tipo: 'number', porDefecto: true },
      { clave: 'horas_operativas_totales', etiqueta: 'Horas Operativas', sqlExpr: 'ir.horas_operativas_totales', tipo: 'number', porDefecto: true },
      { clave: 'horas_parada_totales', etiqueta: 'Horas Parada', sqlExpr: 'ir.horas_parada_totales', tipo: 'number', porDefecto: false },
      { clave: 'mtbf_horas', etiqueta: 'MTBF (hrs)', sqlExpr: 'ir.mtbf_horas', tipo: 'number', porDefecto: true },
      { clave: 'mttr_horas', etiqueta: 'MTTR (hrs)', sqlExpr: 'ir.mttr_horas', tipo: 'number', porDefecto: true },
      { clave: 'disponibilidad_operativa_a', etiqueta: 'Disponibilidad Factor (A)', sqlExpr: 'ir.disponibilidad_operativa_a', tipo: 'number', porDefecto: true },
    ],
  },
};
