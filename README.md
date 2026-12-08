# דף "פניות שמחכות לי" - BizTech

דף עם סיסמה שמציג לנעמי את הפניות שהסוכן בצ'אט העביר אליה, עם כפתור "טיפלתי".

## איך זה בנוי
- הדפדפן מדבר רק עם השרת הזה (`server.js`), לעולם לא ישירות עם n8n.
- השרת פונה ל-Webhook ב-n8n שמוגן ב-Header Auth.
- כל הסודות (סיסמה, כתובת ה-Webhook, מפתח הכותרת) יושבים בקובץ `.env` על השרת בלבד. הקובץ לא נשמר בגיטהאב (`.gitignore`).
- כניסה עם סיסמה, עוגייה חתומה (HttpOnly, Secure, SameSite), והגבלה של 5 ניסיונות כניסה ברבע שעה.
- בלי ספריות חיצוניות: Node.js 18 ומעלה בלבד.

## הרצה
```
cp .env.example .env   # וממלאים את הערכים
node server.js
```
או עם Docker: `docker build -t biztech-panel .` ואז `docker run -d --env-file .env -p 3000:3000 --restart unless-stopped biztech-panel`.
