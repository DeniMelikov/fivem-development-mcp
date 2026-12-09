-- Server console capture: every console message goes through RegisterConsoleListener
-- into a ring buffer of lines with sequence numbers (cursors) for the MCP server.
local Console = {
    lines = {},
    firstSeq = 1,
    lastSeq = 0,
    partial = {},     -- channel -> unfinished line text
    partialAt = {},   -- channel -> time the partial text started
}
Bridge.console = Console

local maxLines = BridgeConfig.ConsoleBufferSize

local function push(channel, message)
    if message == '' then
        return
    end
    Console.lastSeq = Console.lastSeq + 1
    Console.lines[Console.lastSeq] = {
        seq = Console.lastSeq,
        time = Bridge.nowMs(),
        channel = channel,
        message = message,
    }
    while Console.lastSeq - Console.firstSeq + 1 > maxLines do
        Console.lines[Console.firstSeq] = nil
        Console.firstSeq = Console.firstSeq + 1
    end
end

-- A message may hold several lines, or only part of one: buffer until "\n".
-- Must never print anything itself (that would feed back into the listener).
RegisterConsoleListener(function(channel, message)
    channel = tostring(channel or '')
    local text = (Console.partial[channel] or '') .. tostring(message or '')
    local start = 1
    while true do
        local nl = text:find('\n', start, true)
        if not nl then
            break
        end
        push(channel, (text:sub(start, nl - 1):gsub('\r$', '')))
        start = nl + 1
    end
    local rest = text:sub(start)
    if rest ~= '' then
        if not Console.partial[channel] then
            Console.partialAt[channel] = GetGameTimer()
        end
        Console.partial[channel] = rest
    else
        Console.partial[channel] = nil
        Console.partialAt[channel] = nil
    end
end)

--- Pushes unfinished lines older than `maxAgeMs` (0 = all of them).
function Console.flush(maxAgeMs)
    local now = GetGameTimer()
    for channel, text in pairs(Console.partial) do
        if now - (Console.partialAt[channel] or 0) >= (maxAgeMs or 0) then
            Console.partial[channel] = nil
            Console.partialAt[channel] = nil
            push(channel, text)
        end
    end
end

CreateThread(function()
    while true do
        Wait(250)
        Console.flush(250)
    end
end)

--- Lines with seq > since. When `limit` is set, only the newest `limit` lines.
function Console.since(since, limit)
    since = since or 0
    local from = math.max(Console.firstSeq, since + 1)
    if limit and limit > 0 then
        from = math.max(from, Console.lastSeq - limit + 1)
    end
    local out = {}
    for seq = from, Console.lastSeq do
        out[#out + 1] = Console.lines[seq]
    end
    return out
end

Bridge.register('console.read', function(params)
    local since = Bridge.param(params, 'since', 'number', 0)
    local limit = Bridge.param(params, 'limit', 'number', nil)
    Console.flush(0)
    return {
        lines = Console.since(since, limit),
        firstSeq = Console.firstSeq,
        lastSeq = Console.lastSeq,
        truncated = since > 0 and since < Console.firstSeq - 1,
    }
end)
