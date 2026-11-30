# Скопируй в bot_config.py и заполни
# cp bot_config.example.py bot_config.py

BOT_TOKEN = "PUT_TELEGRAM_BOT_TOKEN_HERE"

# Кто может одобрять/отклонять тест и закрывать тикеты командой /close
SUPPORT_ADMIN_IDS = [
    123456789,
    987654321,
]

# ID форум-супергруппы (Topics). Обычно вида -100xxxxxxxxxx
SUPPORT_GROUP_ID = -1001234567890

# 0 = бот сам создаст топик при старте
TRIAL_TOPIC_ID = 0
TRIAL_TOPIC_NAME = "🧪 Заявки на тест"

PAYMENTS_TOPIC_ID = 0
PAYMENTS_TOPIC_NAME = "💳 Оплаты"

DB_PATH = "users_data.db"
TRIAL_DAYS = 2
PANEL_URL = "https://niaoend.com/dashboard"
FORUM_PM_TO = "@support"

# Heleket (https://doc.heleket.com) — ключ Payment API
HELEKET_MERCHANT = "YOUR_MERCHANT_UUID"
HELEKET_API_KEY = "YOUR_PAYMENT_API_KEY"
# опционально публичный URL для webhook; если пусто — бот поллит статус сам
HELEKET_CALLBACK_URL = ""
