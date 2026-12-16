const errors={
  reference:['No se pudo leer la referencia. Prueba con otra imagen.','Cannot read the reference. Try another image.'],
  local_limit:['Espera 3 segundos entre solicitudes. El límite de Studio es de 40 unidades al día UTC.','Wait 3 seconds between requests. Studio allows 40 units per UTC day.'],
  api_quota:['OpenAI indicó que se alcanzó la cuota de la API. Revisa el saldo y los límites del proyecto asociado a la clave.','OpenAI reported an API quota limit. Check the balance and limits of the project linked to the key.'],
  api_rate:['OpenAI está limitando la frecuencia. Espera un momento antes de reintentar.','OpenAI is rate limiting requests. Wait before retrying.'],
  api_key:['OpenAI rechazó la clave configurada en el servidor.','OpenAI rejected the server API key.'],
  access:['OpenAI denegó el acceso. Revisa los permisos del proyecto.','OpenAI denied access. Check project permissions.'],
  model:['El modelo solicitado no está disponible para este proyecto.','The requested model is unavailable for this project.'],
  invalid_request:['OpenAI rechazó el formato de la solicitud.','OpenAI rejected the request format.'],
  refusal:['OpenAI rechazó el contenido. Prueba otra descripción.','OpenAI declined this content. Try another description.'],
  output_limit:['La respuesta alcanzó el límite de salida. Prueba con menos tipos de objetos.','The response hit the output limit. Try fewer object types.'],
  invalid_scene:['El plano recibido no forma un nivel jugable. Prueba con menos capas o una zona de inicio libre.','The plan did not produce a playable level. Try fewer layers or an open starting area.'],
  incomplete:['OpenAI no terminó la respuesta. Vuelve a intentarlo.','OpenAI did not finish the response. Try again.'],
  invalid_image:['La respuesta no contiene una imagen PNG válida.','The response does not contain a valid PNG.'],
  invalid_response:['La API devolvió una respuesta ilegible.','The API returned an unreadable response.'],
  timeout:['Se agotó el tiempo de generación.','Generation timed out.'],
  internal:['Studio no pudo preparar la solicitud.','Studio could not prepare this request.'],
  network:['Studio perdió la conexión con OpenAI.','Studio lost the connection to OpenAI.'],
  upstream:['El servicio de OpenAI devolvió un error. Inténtalo más tarde.','OpenAI returned a service error. Try again later.'],
}

export function artError(data,status,es){
  const code=data?.code
  const message=Object.hasOwn(errors,code)?errors[code][es?0:1]:
    status===429?errors.local_limit[es?0:1]:
    (es?'No se completó la generación. Código ':'Generation failed. Status ')+status
  return message+(data?.restored?(es?' Se devolvió la cuota de Studio.':' Studio quota was restored.'):'')
}
