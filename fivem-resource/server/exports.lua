-- `export.call` on the server side: exports[resource][name](...).

Bridge.register('export.call', function(params)
    return McpInvoke.export(params.resource, params.name, params.args, params.argc)
end)
