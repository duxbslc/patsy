// Scriptable · Patsy. Для подключения скопируйте ключ в настройках Patsy.
const keyName = "patsy.widget.v1"
const cacheName = keyName+".summary"
const endpoint = "https://uoqllfflrokalxsbnenf.supabase.co/rest/v1/rpc/patsy_widget_read"
const apiKey = "sb_publishable_Ol8ngGnWWB3TD0rcykULxA_fb7_ALvS"
const files = FileManager.local()
const path = files.joinPath(files.documentsDirectory(), "patsy-widget.json")
const now = new Date()
const today = [now.getFullYear(), now.getMonth()+1, now.getDate()]
  .map(n => String(n).padStart(2,"0")).join("-")
let data = files.fileExists(path) ? JSON.parse(files.readString(path)) : null
const clipboard = config.runsInApp ? (Pasteboard.pasteString() || "").trim() : ""
const pairing = /^patsy:[a-f0-9]{64}$/.test(clipboard)
let token = Keychain.contains(keyName) ? Keychain.get(keyName) : ""
let offline = false
let problem = ""
if (config.runsInApp && !pairing && (!token || clipboard.startsWith('{"patsy":1,'))) {
  let next
  try { next = JSON.parse(clipboard) } catch {}
  const valid = next?.patsy === 1 && next.today === today &&
    (next.daily === null || Number.isSafeInteger(next.daily) && next.daily >= 0) &&
    Array.isArray(next.dates) && next.dates.length <= 30 &&
    next.dates.every(d => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d))
  const dialog = new Alert()
  dialog.title = "Patsy"
  if (valid) {
    dialog.message = "Заменить сводку и напоминания? Платёжных дней в ближайшие 30 дней: " + next.dates.length
    dialog.addAction("Обновить и напоминать в 09:00")
    dialog.addAction("Обновить без напоминаний")
    dialog.addCancelAction("Отмена")
    const choice = await dialog.presentAlert()
    if (choice >= 0) {
      data = next
      files.writeString(path, JSON.stringify(next))
      const old = (await Notification.allPending()).filter(n => n.threadIdentifier === "patsy.bills")
      if (old.length) await Notification.removePending(old.map(n => n.identifier))
      if (choice === 0) for (const date of new Set(next.dates)) {
        const time = new Date(date+"T09:00:00")
        if (!(time > now)) continue
        const n = new Notification()
        n.threadIdentifier = "patsy.bills"
        n.title = "Patsy"
        n.body = "На сегодня запланирован платёж"
        n.setTriggerDate(time)
        await n.schedule()
      }
    }
  } else {
    dialog.message = "Скопируйте ключ виджета или ручную сводку в настройках Patsy и запустите скрипт повторно."
    dialog.addAction("ОК")
    await dialog.presentAlert()
  }
}
if (pairing || token) {
  data = null
  const request = new Request(endpoint)
  request.method = "POST"
  request.timeoutInterval = 10
  request.headers = {"Content-Type":"application/json",apikey:apiKey}
  request.body = JSON.stringify({secret:pairing ? clipboard.slice(6) : token})
  try {
    const raw = await request.loadString()
    if (request.response.statusCode !== 200) throw Error()
    const summary = JSON.parse(raw || "null")
    if (!summary) {
      problem = "Проверьте ключ и синхронизацию"
      if (!pairing && Keychain.contains(cacheName)) Keychain.remove(cacheName)
    } else {
      if (!summary.today || !summary.days) throw Error()
      if (pairing) {
        Keychain.set(keyName,clipboard.slice(6))
        Pasteboard.copyString("")
      }
      data = {...summary,updated:now.getTime()}
      Keychain.set(cacheName,JSON.stringify(data))
    }
  } catch {
    offline = true
    if (!pairing && Keychain.contains(cacheName)) data = JSON.parse(Keychain.get(cacheName))
    if (!data) problem = "Нет связи с Patsy"
  }
}
const widget = new ListWidget()
widget.url = "https://duxbslc.github.io/patsy/"
const family = config.widgetFamily || "small"
const lock = family.startsWith("accessory")
const privateMode = (args.widgetParameter || "").trim().toLowerCase() === "private"
// Cloud dates follow Moscow time. Manual snapshots use the device calendar.
const cloudDay = new Date(now.getTime()+3*3600000).toISOString().slice(0,10)
const current = data && data.today === (data.updated ? cloudDay : today)
const percent = data?.percent == null ? "—" : data.percent+"%"
const money = n => n.toLocaleString("ru-RU")+" ₽"
const value = !current ? "—" : privateMode ? percent : data.daily == null ? "Нет лимита" : money(data.daily)
const stamp = data?.updated ? new Date(data.updated).toTimeString().slice(0,5) : "Вручную"
const status = problem || (!current ? "Обновите сводку" : (offline ? "Офлайн · " : "")+stamp)
if (!lock)
widget.backgroundColor = Color.dynamic(new Color("F1F2EC"), new Color("1C221E"))
function line(value,size) {
  const text = widget.addText(value)
  text.font = Font.semiboldSystemFont(size)
  if (!lock) text.textColor = Color.dynamic(new Color("1C221E"), new Color("F1F2EC"))
  text.lineLimit = 1
  text.minimumScaleFactor = 0.6
}
if (family === "accessoryInline") {
  line("Patsy · "+(current ? value+(offline ? " ↻" : "") : status),13)
} else if (family === "accessoryCircular") {
  widget.setPadding(0,0,0,0)
  const label = widget.addText(current ? percent : "—")
  label.centerAlignText()
  label.font = Font.boldSystemFont(16)
  label.minimumScaleFactor = 0.6
  if (offline) label.textOpacity = 0.6
} else if (lock) {
  widget.setPadding(0,0,0,0)
  line(value,19)
  line(privateMode ? "Остаток бюджета" : "На день",12)
  line(status,10)
} else {
  line(privateMode ? "Patsy · остаток" : "Patsy · на день",13)
  widget.addSpacer()
  line(value,26)
  if (current && family !== "small" && data.remaining != null) {
    widget.addSpacer(6)
    line((privateMode ? "" : money(data.remaining)+" · ")+data.days+" дн. до конца периода",13)
    if (!privateMode) line("Осталось "+percent+" бюджета",12)
  }
  widget.addSpacer()
  line(status,12)
}
const midnight = data?.updated ? Date.parse(cloudDay+"T00:00:00+03:00")+86400000 :
  new Date(now.getFullYear(),now.getMonth(),now.getDate()+1).getTime()
widget.refreshAfterDate = new Date(Math.min(now.getTime()+15*60000,midnight))
Script.setWidget(widget)
if (config.runsInApp) await widget.presentSmall()
Script.complete()
