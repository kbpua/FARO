// Never log Axios errors/configs, URLs with queries, or upstream response bodies.
function describeFailure(error, durationMs = 0) {
  const response=error.response;
  const httpStatus=response?.status || error.diagnostic?.httpStatus || null;
  const contentType=String(response?.headers?.['content-type'] || error.diagnostic?.contentType || '').slice(0,100) || null;
  const category=httpStatus===429 || error.code==='UPSTREAM_RATE_LIMIT'?'rate_limit':httpStatus===403?'forbidden':
    [408,504].includes(httpStatus) || ['ECONNABORTED','ETIMEDOUT','TIMEOUT','ABORT_ERR'].includes(error.code)?'timeout':
    ['INVALID_RESPONSE','OVERPASS_RUNTIME','API_FORMAT'].includes(error.code)?'unexpected_format':
    httpStatus?'http_error':error.code==='CLIENT_CONFIGURATION'?'configuration':error.code==='BACKOFF'?'backoff':error.code==='QUEUE_FULL'?'busy':'network_error';
  return {httpStatus,contentType,durationMs,category};
}
function logDiagnostic(provider, diagnostic) { console.info(JSON.stringify({event:'upstream',provider,...diagnostic})); }
async function upstream(provider, action, validate = () => true) {
  const start=Date.now();let response;
  try {
    response=await action();
    if(!validate(response.data)) throw Object.assign(Error('Unexpected upstream response'),{code:'INVALID_RESPONSE',response});
    const diagnostic={httpStatus:response.status || 200,contentType:response.headers?.['content-type'] || null,durationMs:Date.now()-start,category:'success'};
    logDiagnostic(provider,diagnostic);
    return {...response,diagnostic};
  } catch(error) {
    if(response && !error.response) error.response=response;
    error.diagnostic=describeFailure(error,Date.now()-start);
    logDiagnostic(provider,error.diagnostic);
    throw error;
  }
}
module.exports={describeFailure,logDiagnostic,upstream};
