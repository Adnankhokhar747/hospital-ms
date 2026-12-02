HOSPITAL MANAGEMENT - OFFLINE (LAN) INSTALL
===========================================

The system runs on ONE computer in the hospital (the "server PC"). Every other computer on the
hospital's network / WiFi opens it in Chrome or Edge. No internet is needed.

Server PC: Windows 10 / 11 (64-bit), 4 GB RAM or more, SSD recommended. Keep it on during working
hours, and give it a FIXED IP address in the router (so the address does not change).

INSTALL (first time)
--------------------
1. Double-click HMS-Setup-x.y.z.exe, click Yes for administrator rights, then Next > Install.
   (Or, with the zip: extract it and double-click "Install HMS.bat".)
   It installs to C:\HMS, starts automatically with Windows and opens the browser.
3. The browser shows the ACTIVATION page and this computer's Install ID (e.g. ABCD-1234-EFGH-5678).
   Send the Install ID to your software provider. They send back a license key (a .key file or text).
4. Paste the key (or click "Load .key file"), enter the admin name, email and password -> Activate.
5. Log in with that email and password. Add doctors, users, etc.

OTHER COMPUTERS
---------------
The installer shows the address, e.g.  http://192.168.1.10  (or http://192.168.1.10:8080).
Type it in Chrome / Edge on the reception, lab and pharmacy computers and bookmark it.

RENEWING THE LICENSE
--------------------
Before it ends, the admin sees a yellow notice. Get a new key from the provider and enter it in
Administration > License. If it already expired, the login page has an "Enter license key" link.
After expiry there are 7 grace days with a warning; then login stops until a new key is entered.
Do not change the computer's date backwards - the system detects it and locks.

BACKUPS
-------
* Automatic: every 12 hours while the server runs, into C:\HMS\data\backups (last 30 kept).
* "Backup now.bat": makes one immediately. Drag a USB drive / folder onto it to copy there too.
* Second copy every time: edit C:\HMS\app\.env, set BACKUP_COPY_TO='D:\HMS-Backup' (or a USB
  drive letter), then restart the server.
* Please copy C:\HMS\data to a USB drive every week as well. A broken disk loses everything.
* "Restore backup.bat": puts an old backup back (the current data is saved first).

DAILY USE
---------
* Server starts by itself with Windows. "Stop HMS.bat" / "Start HMS.bat" if needed.
* Logs: C:\HMS\data\logs

UPGRADE
-------
Run the new HMS-Setup-x.y.z.exe (or the new zip's "Install HMS.bat"). Data, license, backups and
settings are kept; a copy of the database is saved in data\backups before the upgrade.

MOVING TO A NEW SERVER PC
-------------------------
Install on the new PC, then stop it, copy the old C:\HMS\data\hms.sqlite into the new C:\HMS\data,
and ask the provider for a key with the NEW Install ID.

------------------------------------------------------------------------------------------------
ROMAN URDU
------------------------------------------------------------------------------------------------
* System hospital ke EK computer (server PC) par chalta hai. Baqi computers WiFi / LAN se browser
  mein us ka address kholte hain. Internet ki zaroorat nahi.
* Install: HMS-Setup.exe par double click -> Yes -> Next -> Install (ya zip nikaal kar
  "Install HMS.bat"). Browser mein Install ID
  nazar aayega; yeh software provider ko bhejein. Woh license key bhejega. Key paste karein, admin
  ka naam / email / password likh kar Activate karein, phir login karein.
* Doosre computers: installer jo address dikhaye (jaise http://192.168.1.10) woh Chrome mein kholein.
* License khatam hone se pehle peeli (yellow) line aati hai. Nayi key Administration > License mein
  daalein. Khatam hone ke baad 7 din mohlat, phir login band. Computer ki date peeche na karein.
* Backup har 12 ghante khud banta hai (C:\HMS\data\backups). "Backup now.bat" se foran banaayein.
  Har hafte C:\HMS\data USB mein copy karein. Purana backup wapis laane ke liye "Restore backup.bat".
* Naya version: naya HMS-Setup.exe chalaayein - data, license aur backups mehfooz rehte hain.
* Uninstall: Windows Settings > Apps > Hospital Management System. Data delete karne se pehle poochta hai.
