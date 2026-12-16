// Kept apart from reconstruct.js so the UI can label steps without loading it.
export const RECONSTRUCT_STEPS=['prepare','inventory','background','layers','validate']
export const STEP_LABELS={
  es:{prepare:'Preparar referencia',inventory:'Detectar objetos y terreno',background:'Reconstruir el fondo',layers:'Separar capas',validate:'Validar el nivel'},
  en:{prepare:'Prepare reference',inventory:'Detect objects and terrain',background:'Rebuild background',layers:'Separate layers',validate:'Validate level'},
}


export const DESCRIBE_STEPS=['plan','repair','validate','artwork']
export const DESCRIBE_LABELS={
  es:{plan:'Diseñar y comprobar el plano',repair:'Reparar el terreno',validate:'Validar el nivel',artwork:'Dibujar props originales'},
  en:{plan:'Design and check the plan',repair:'Repair terrain',validate:'Validate level',artwork:'Draw original props'},
}
