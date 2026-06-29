# Мануал по апгрейду voice stack для исходящих звонков

> **Источник:** внешняя рекомендация, сохранена дословно для будущей работы.
> **Применимость к PulseSales:** см. секцию [«План внедрения»](#план-внедрения-pulsesales) в конце.

## Обзор

Этот документ собирает рекомендации по доработке голосового стека для исходящих звонков с использованием OpenAI Realtime API, чтобы снизить ложные прерывания, сделать голос более естественным и повысить управляемость разговора. OpenAI Realtime поддерживает настройку voice activity detection, ручное управление ответами, прерыванием и усечением аудио, что позволяет построить более устойчивый production pipeline.

Текущая целевая архитектура должна разделять телефонию, аудиообработку, realtime-диалог, policy-слой и воспроизведение, потому что проблемы качества разговора обычно возникают сразу в нескольких слоях, а не только в prompt-инструкциях.

## Целевая архитектура

Рекомендуемая схема для продакшна: **телефония → media bridge → аудио-нормализация → OpenAI Realtime → policy layer → playback control/TTS**. При использовании Twilio bidirectional Media Streams аудио передаётся по WebSocket как `audio/x-mulaw` 8 kHz в base64, а это хорошо сочетается с настройкой OpenAI Realtime на `audio/pcmu`, что упрощает мост между системами.

Минимальный production-контур:

- Twilio `<Stream>` на собственный WebSocket bridge.
- Bridge на Node.js с отдельным подключением к OpenAI Realtime.
- `session.update` с `semantic_vad` как базовым режимом turn detection.
- `create_response: false` и `interrupt_response: false`, чтобы управлять ответами вручную.
- Собственная debounce-логика на стороне сервера перед прерыванием агента и перед запуском нового ответа.

## Почему возникают ложные прерывания

По умолчанию модель может слишком чувствительно реагировать на фоновые звуки, телевизор, кашель, дыхание, обрывки речи или аудио артефакты телефонной линии. OpenAI указывает, что `server_vad` определяет конец и начало реплики на основе аудиосигнала и пауз, тогда как `semantic_vad` учитывает признаки смыслового завершения фразы и обычно меньше склонен преждевременно перебивать пользователя.

Если оставить автоответы и автопрерывание включёнными, каждый ложный сигнал о начале речи может немедленно оборвать аудиовывод агента. Поэтому более устойчивый продакшн-подход заключается в том, чтобы оставить детекцию речи, но выключить автоматическое прерывание и автоматическое создание ответа, а решение принимать через собственную серверную логику.

## Шаг 1. Базовая настройка сессии

Базовая конфигурация должна создаваться сразу после открытия WebSocket-соединения с OpenAI Realtime. Для задач телефонного разговора уместно использовать `semantic_vad` с низкой или средней eagerness, встроенный аудиовыход и короткие устные инструкции по стилю речи.

Пример стартовой конфигурации:

```json
{
  "type": "session.update",
  "session": {
    "type": "realtime",
    "model": "gpt-realtime",
    "output_modalities": ["audio"],
    "audio": {
      "input": {
        "format": { "type": "audio/pcmu" },
        "turn_detection": {
          "type": "semantic_vad",
          "eagerness": "low",
          "create_response": false,
          "interrupt_response": false
        }
      },
      "output": {
        "format": { "type": "audio/pcmu" },
        "voice": "marin"
      }
    },
    "instructions": "Ты звучишь как уверенный, вежливый, живой оператор. Говори короткими естественными фразами. Не произноси длинные абзацы. После вопроса делай короткую паузу. При перебивании сразу замолкай и слушай."
  }
}
```

OpenAI отдельно отмечает встроенные голоса `marin` и `cedar` как лучшие по качеству среди рекомендованных голосов для синтеза, а голос нужно выбирать в начале сессии, так как после первого аудиоответа его уже нельзя поменять.

## Шаг 2. WebSocket bridge между Twilio и OpenAI

Серверный bridge должен принимать поток от Twilio, пересылать входящее аудио в OpenAI Realtime и отправлять обратно аудиодельты модели в телефонную линию. Twilio Media Streams использует сообщения `start`, `media`, `stop` и ожидает аудиопоток в формате `audio/x-mulaw` 8 kHz base64.

Ниже приведён базовый каркас bridge на Node.js:

```js
import WebSocket, { WebSocketServer } from "ws";
import express from "express";
import http from "http";

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const PORT = process.env.PORT || 3000;

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/twilio-stream" });

app.post("/twiml", (req, res) => {
  res.type("text/xml").send(`
    <Response>
      <Start>
        <Stream url="wss://your-host/twilio-stream" />
      </Start>
      <Pause length="60" />
    </Response>
  `);
});

wss.on("connection", (twilioWs) => {
  const openaiWs = new WebSocket("wss://api.openai.com/v1/realtime?model=gpt-realtime", {
    headers: {
      Authorization: `Bearer ${OPENAI_API_KEY}`,
      "OpenAI-Beta": "realtime=v1"
    }
  });

  const state = {
    streamSid: null,
    lastAssistantItemId: null,
    playedAudioMs: 0,
    assistantSpeaking: false,
    pendingInterrupt: null,
    userSpeechStartedAt: null
  };

  openaiWs.on("open", () => {
    openaiWs.send(JSON.stringify({
      type: "session.update",
      session: {
        type: "realtime",
        model: "gpt-realtime",
        output_modalities: ["audio"],
        audio: {
          input: {
            format: { type: "audio/pcmu" },
            turn_detection: {
              type: "semantic_vad",
              eagerness: "low",
              create_response: false,
              interrupt_response: false
            }
          },
          output: {
            format: { type: "audio/pcmu" },
            voice: "marin"
          }
        },
        instructions: "Ты живой телефонный оператор. Говори коротко, естественно, по-человечески. Не тараторь. После важных вопросов делай микропаузу."
      }
    }));
  });

  twilioWs.on("message", (raw) => {
    const msg = JSON.parse(raw.toString());

    if (msg.event === "start") {
      state.streamSid = msg.start.streamSid;
      return;
    }

    if (msg.event === "media") {
      openaiWs.send(JSON.stringify({
        type: "input_audio_buffer.append",
        audio: msg.media.payload
      }));
      return;
    }

    if (msg.event === "stop") {
      openaiWs.close();
    }
  });

  openaiWs.on("message", (raw) => {
    const event = JSON.parse(raw.toString());

    if (event.type === "response.output_audio.delta" || event.type === "response.audio.delta") {
      state.assistantSpeaking = true;
      if (event.item_id) state.lastAssistantItemId = event.item_id;

      twilioWs.send(JSON.stringify({
        event: "media",
        streamSid: state.streamSid,
        media: { payload: event.delta }
      }));

      state.playedAudioMs += 20;
      return;
    }

    if (event.type === "input_audio_buffer.speech_started") {
      state.userSpeechStartedAt = Date.now();
      scheduleInterruptDebounce(openaiWs, twilioWs, state);
      return;
    }

    if (event.type === "input_audio_buffer.speech_stopped") {
      maybeCreateResponse(openaiWs, state);
      return;
    }

    if (event.type === "response.done" || event.type === "response.completed") {
      state.assistantSpeaking = false;
      state.playedAudioMs = 0;
      return;
    }
  });

  twilioWs.on("close", () => openaiWs.close());
  openaiWs.on("close", () => twilioWs.close());
});

function scheduleInterruptDebounce(openaiWs, twilioWs, state) {
  if (!state.assistantSpeaking) return;
  if (state.pendingInterrupt) clearTimeout(state.pendingInterrupt);

  state.pendingInterrupt = setTimeout(() => {
    openaiWs.send(JSON.stringify({ type: "response.cancel" }));

    if (state.lastAssistantItemId) {
      openaiWs.send(JSON.stringify({
        type: "conversation.item.truncate",
        item_id: state.lastAssistantItemId,
        content_index: 0,
        audio_end_ms: state.playedAudioMs
      }));
    }

    twilioWs.send(JSON.stringify({
      event: "clear",
      streamSid: state.streamSid
    }));

    state.assistantSpeaking = false;
    state.pendingInterrupt = null;
  }, 320);
}

function maybeCreateResponse(openaiWs, state) {
  const speechMs = Date.now() - (state.userSpeechStartedAt || Date.now());
  if (speechMs < 250) return;

  openaiWs.send(JSON.stringify({
    type: "response.create",
    response: { output_modalities: ["audio"] }
  }));
}

server.listen(PORT, () => {
  console.log(`Server listening on ${PORT}`);
});
```

## Шаг 3. Debounce и корректное усечение ответа

При работе через обычный WebSocket OpenAI не знает, сколько миллисекунд аудио уже реально дошло до абонента. Поэтому при перебивании необходимо остановить вывод, посчитать фактически проигранное время и отправить `conversation.item.truncate`, чтобы модель не считала непрозвучавший хвост своей реплики частью истории разговора.

Стартовые боевые параметры:

- interruption debounce: **280–400 мс**
- minimum speech before reply: **250–500 мс**
- `semantic_vad.eagerness`: **`low`**
- cooldown после `response.cancel`: **150–250 мс**

Если линия особенно шумная, можно перейти на `server_vad` и настроить его жёстче. OpenAI позволяет изменять `threshold`, `prefix_padding_ms` и `silence_duration_ms`, чтобы адаптировать систему к шумной среде.

```json
{
  "type": "session.update",
  "session": {
    "audio": {
      "input": {
        "format": { "type": "audio/pcmu" },
        "turn_detection": {
          "type": "server_vad",
          "threshold": 0.72,
          "prefix_padding_ms": 400,
          "silence_duration_ms": 850,
          "create_response": false,
          "interrupt_response": false
        }
      }
    }
  }
}
```

## Шаг 4. Настройка более естественной речи

Синтетичность чаще всего возникает не только из-за голоса, но и из-за формы текста. Если модель строит длинные, идеальные, письменные абзацы, результат в телефонии почти всегда звучит как TTS, даже при хорошем голосе.

Поэтому в системных инструкциях нужно жёстко ограничивать форму устной речи:

```txt
Правила устной речи:
- Одна реплика = 1 мысль.
- Длина фразы обычно 6–14 слов.
- Не используй книжные формулировки.
- Разрешены естественные маркеры речи: "смотрите", "подскажите", "секунду", "да, понимаю".
- После вопроса делай короткую паузу.
- Не перечисляй длинными списками.
- Если собеседник перебил, остановись и сначала коротко подтверди, что услышал его.
- Не используй в одной реплике более двух придаточных предложений.
```

Дополнительно можно применить простой постпроцессор текста, если часть логики будет перенесена в chained pipeline:

```js
function humanizeUtterance(text) {
  return text
    .replace(/\. /g, ".  ")
    .replace(/\? /g, "?  ")
    .replace(/, /g, ", ")
    .replace(/\s{2,}/g, " ")
    .trim();
}
```

## Шаг 5. Логирование и метрики

Качество улучшения нужно оценивать не только субъективно по прослушке, но и через метрики. OpenAI Realtime отдаёт события жизненного цикла аудио и turn detection, а Twilio Media Streams позволяет фиксировать момент поступления и возврата аудио по каждому звонку.

Минимальный набор метрик:

- **false interruption rate**
- **assistant cut-off rate**
- **time to first audio**
- **average user turn length**
- доля реплик, отменённых до 500 мс
- процент звонков, где абонент просит повторить

```js
function logEvent(type, meta = {}) {
  console.log(JSON.stringify({
    ts: new Date().toISOString(),
    type,
    ...meta
  }));
}
```

## Шаг 6. Следующий уровень апгрейда

Если даже после ручного контроля прерываний и style tuning голос всё ещё кажется неестественным, следующая стадия — разделение conversational engine и voice engine. OpenAI Realtime хорошо подходит для low-latency turn-taking и realtime-диалога, но для максимально реалистичной подачи в телефонии разумно оставить его как reasoning-слой, а финальную речь синтезировать отдельным voice stack.

Приоритет апгрейдов:

1. **Этап 1:** ручное управление прерываниями поверх OpenAI Realtime
2. **Этап 2:** фильтр фоновой речи и классификатор media/noise до отправки в модель
3. **Этап 3:** отдельный spoken-style rewriter
4. **Этап 4:** premium TTS на выходе (ElevenLabs / Cartesia / PlayHT)
5. **Этап 5:** policy engine для objections, compliance и recovery logic

Этот порядок даёт лучший баланс между скоростью внедрения и реальным улучшением качества звонка.

---

# План внедрения PulseSales

> Анализ применимости каждого шага к текущей кодовой базе.
> **Текущее состояние:** браузерные test-call'ы через WebRTC, нет Twilio, нет PSTN, нет Node.js bridge.

## Матрица применимости

| Шаг | Применимо сейчас? | Где правим | Стоимость | Приоритет |
|---|---|---|---|---|
| 1. Базовая session config (`semantic_vad`, voice `marin`) | ✅ Частично | [test-call/page.tsx](../dashboard/app/test-call/page.tsx), [openai_realtime_provider.py](../backend/app/services/openai_realtime_provider.py) | XS — 1 час | **HIGH** |
| 2. Twilio↔OpenAI WebSocket bridge | ❌ Требует новый сервис | новый `bridge/` сервис | L — несколько дней + Twilio account | LATER |
| 3. Debounce + `conversation.item.truncate` | ⚠️ Только после Шага 2 | bridge | M | LATER |
| 4. Style instructions для устной речи | ✅ Полностью | [openai_realtime_provider.py:20](../backend/app/services/openai_realtime_provider.py#L20) `build_sales_prompt` | XS — 30 мин | **HIGH** |
| 4b. Спикинг-стиль постпроцессор | ❌ Не нужен (single-pipeline) | n/a | n/a | SKIP |
| 5. Логирование событий + метрики | ✅ Частично | [test-call/page.tsx](../dashboard/app/test-call/page.tsx), [webhooks.py](../backend/app/routers/webhooks.py) | S | MEDIUM |
| 6. Premium TTS + reasoning split | ❌ Major rebuild | новая архитектура | XL | FAR LATER |

## Что делаем сейчас (этот спринт)

### A) Switch на `semantic_vad` (опционально, через UI)

В [test-call/page.tsx](../dashboard/app/test-call/page.tsx) добавить переключатель **VAD mode**: `server_vad` (текущий, по умолчанию) ↔ `semantic_vad` с `eagerness: "low"`. Дать возможность пользователю выбирать на лету и смотреть, какой режим лучше для его микрофона/среды.

**Почему не переключаем сразу всех:** `semantic_vad` пока в beta, может вести себя нестабильно с разными голосами. Выбор пусть остаётся за пользователем.

### B) Добавить voices `marin` и `cedar` в dropdown

Сейчас в [test-call/page.tsx:9](../dashboard/app/test-call/page.tsx#L9) есть 11 голосов. Добавить `marin` и `cedar` как **рекомендованные** в начало списка (если они доступны для `gpt-realtime-2`).

### C) Усилить spoken-style rules в системном prompt

В [openai_realtime_provider.py:20](../backend/app/services/openai_realtime_provider.py#L20) функция `build_sales_prompt` уже содержит секцию `# Style`. Расширить её правилами из Шага 4: длина фразы 6–14 слов, одна мысль на реплику, не больше двух придаточных, при перебивании — короткое подтверждение.

### D) Расширенное логирование

Уже сделано: backend логирует webhook'и в `docker compose logs backend`, фронтенд показывает event counter и raw event log.

**Дополнить:** отдельный счётчик `false_interruption_count` (когда `response.cancel` срабатывает в течение <500мс после `response.audio.delta`) — это уже первая метрика из Шага 5.

## Что НЕ делаем сейчас (отложено)

### Шаг 2: Twilio Media Streams bridge

**Почему не сейчас:**
1. Требует Twilio account + куплен номер + настройка SIP trunk.
2. Требует поднимать новый Node.js сервис в `docker-compose.yml`.
3. Текущий MVP работает через браузер — это валидный demo для портфолио.
4. Браузерный WebRTC сам управляет audio playback и прерываниями нативно — `conversation.item.truncate` менее критичен.

**Когда делать:** когда появится клиент, которому нужны реальные исходящие телефонные звонки. Тогда:
- Создать `bridge/` (Node.js + ws) — каркас уже есть в этом мануале (Шаг 2).
- Добавить в `docker-compose.yml` под profile `pstn`.
- Реализовать `place_call_pstn` в [openai_realtime_provider.py:150](../backend/app/services/openai_realtime_provider.py#L150) — сейчас он `NotImplementedError`.

### Шаг 6: Split conversational + voice engine (premium TTS)

**Почему не сейчас:**
1. Реальная задержка двух pipeline'ов (Realtime → text → TTS) добавит ~400–800мс latency. Это убивает ощущение живой речи.
2. Стоимость x2–x3 на минуту звонка.
3. Нужно только если кто-то конкретно жалуется на голос Realtime API. Сейчас `marin`/`cedar` достаточно.

## Дорожная карта

```
Сейчас (это сделано или делаем сразу):
  ✅ Visible event counter в test-call
  ✅ Backend webhook logging + fallback matching
  ✅ Voice/tone/pace/language picker в test-call
  ✅ Mute toggle, snapshot save
  ✅ Логотип PulseSalesAI + theme toggle
  ⏳ Voices marin/cedar в dropdown
  ⏳ semantic_vad toggle
  ⏳ Расширенный spoken-style prompt
  ⏳ false_interruption metric

Q3 (если будет реальный traction):
  ◯ Twilio bridge (Шаг 2)
  ◯ Manual interrupt + truncate (Шаг 3)
  ◯ Production VAD tuning per call profile
  ◯ Реальные исходящие звонки → place_call_pstn

Q4+ (только при конкретной потребности):
  ◯ Premium TTS layer (ElevenLabs / Cartesia)
  ◯ Reasoning/voice split
  ◯ Policy engine для compliance/objections
```

## Связанные файлы

- [docs/ARCHITECTURE.md](ARCHITECTURE.md) — текущая архитектура
- [docs/FORK_GUIDE.md](FORK_GUIDE.md) — как переключать провайдеров
- [backend/app/services/openai_realtime_provider.py](../backend/app/services/openai_realtime_provider.py) — где живёт system prompt
- [dashboard/app/test-call/page.tsx](../dashboard/app/test-call/page.tsx) — где настраивается VAD/voice/style
