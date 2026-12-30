# NatEx Attendance

An attendance app I built for my own work record at the courier company I work for. One tap checks me in, the check-out time fills itself at 5:00 PM, overtime is logged with a reason and a running timer, and the month comes out as an Excel sheet with two tabs: the attendance sheet and the overtime sheet. Everything is on the phone, so it works with no signal.

I built it because the paper sheet at the end of the month never matched what I actually worked.

## What it does

- **Check in** with one button. Inside the 8:30 to 9:00 window it counts as on time; after 9:00 the day is marked late.
- **Check-out writes itself** at 5:00 PM, so nothing has to be remembered at the end of the day.
- **Leave is automatic.** Sundays count as leave, the gazetted 2027 holiday list is built in, and any day can be marked as a holiday by hand and un-marked again.
- **Overtime** is logged with a start, an end and a reason. Morning overtime (before 8:30) and evening overtime (after 5:00 PM) are counted separately, and a reason is required.
- **A running timer.** While overtime is open, a notification shows the start time, the reason and the elapsed time, and the end is stamped when it is stopped.
- **Two views of the month**: the whole month as a grid (number, date, weekday, attendance, reason), and the same month with only the overtime.
- **Excel out.** One tap writes a real .xlsx with two tabs, Month working Sheet and Only Over Time, saves it to Downloads and opens the share sheet.
- **Reminders** at 8:30 and 8:50 if I have not checked in, and a 5:00 PM note only on days I did check in. Sundays stay quiet.

## How it is built

- The interface is plain HTML, CSS and JavaScript: `assets/index.html`, `assets/style.css` and `assets/app.js`, with `assets/xlsx.js` writing the Excel file. No framework and no build step.
- The APK is a WebView over the page inside it (`java/lk/natex/attendance/MainActivity.java`), and Android exposes three calls to the page: read the saved JSON, save it, and save a file to Downloads.
- The record is one JSON object in the app's own preferences, keyed by month and then by day. A plain browser falls back to local storage.
- `ReminderScheduler` sets three daily alarms; `ReminderReceiver` decides whether to notify, from the saved record, and re-schedules after a reboot. `Notifier` holds the channel and the three notification styles.
- `OtTimerService` is a foreground service that runs while an overtime entry has a start and no end. It is started and stopped by the same save call that writes the record, so the notification cannot drift from the data.
- The Excel bytes are built in the page and handed to Android as base64; Android writes them into Downloads through MediaStore on Android 10 and later.

## Install

The APK is attached to the latest release on this repository. It installs over the previous version (same signing key), so nothing is lost on an update.

## Repo layout

```
assets/index.html    the page shell
assets/app.js        records, the month, overtime, the Excel builder
assets/style.css     styles
assets/xlsx.js       the .xlsx writer
java/...             the Android shell, reminders, notifications, overtime timer
AndroidManifest.xml  the wrapper manifest
```
