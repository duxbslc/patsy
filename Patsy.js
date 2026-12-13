// Scriptable для iPhone. Запускайте вручную после копирования сводки в Patsy.
const files = FileManager.local()
const path = files.joinPath(files.documentsDirectory(), "patsy-widget.json")
const now = new Date()
const today = [now.getFullYear(), now.getMonth()+1, now.getDate()]
  .map(n => String(n).padStart(2,"0")).join("-")
let data = files.fileExists(path) ? JSON.parse(files.readString(path)) : null
if (config.runsInApp) {
  let next
  try { next = JSON.parse(Pasteboard.pasteString()) } catch {}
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
    dialog.message = "Скопируйте сегодняшнюю сводку в настройках Patsy."
    dialog.addAction("ОК")
    await dialog.presentAlert()
  }
}
const widget = new ListWidget()
widget.backgroundColor = Color.dynamic(new Color("F1F2EC"), new Color("1C221E"))
function line(value,size) {
  const text = widget.addText(value)
  text.font = Font.semiboldSystemFont(size)
  text.textColor = Color.dynamic(new Color("1C221E"), new Color("F1F2EC"))
  text.minimumScaleFactor = 0.6
}
line("Patsy · на день",13)
widget.addSpacer()
line(data?.today !== today ? "Обновите сводку" :
  data.daily === null ? "Нет лимита" : data.daily.toLocaleString("ru-RU")+" ₽",23)
widget.addSpacer()
line(data ? "Сводка за "+data.today.slice(5).split("-").reverse().join(".") : "Настройки Patsy",12)
widget.refreshAfterDate = new Date(now.getFullYear(),now.getMonth(),now.getDate()+1)
Script.setWidget(widget)
if (config.runsInApp) await widget.presentSmall()
Script.complete()
