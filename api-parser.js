const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
const fs = require('fs');

puppeteer.use(StealthPlugin());

class VprokParser {
    constructor(targetUrl) {
        this.targetUrl = targetUrl;
        this.browser = null;
        this.page = null;
        this.finalProducts = null;
    }

    /**
     * Рекурсивный поиск товаров
     */
    findProducts(obj) {
        if (!obj || typeof obj !== 'object') return null;
        if (Array.isArray(obj)) {
            if (obj.length > 0 && obj[0].productId) return obj;
        }
        for (let key in obj) {
            const result = this.findProducts(obj[key]);
            if (result) return result;
        }
        return null;
    }

    /**
     * Обработка сетевых ответов
     */
    async handleResponse(response) {
        const url = response.url();
        const type = response.request().resourceType();

        if (type === 'document' && url.includes('/catalog/')) {
            try {
                const text = await response.text();
                const match = text.match(/<script id="__NEXT_DATA__" type="application\/json">(.*?)<\/script>/);

                if (match && match[1]) {
                    const jsonData = JSON.parse(match[1]);
                    this.finalProducts = this.findProducts(jsonData);
                }
            } catch (e) {
                // В тихом режиме пропускаем ошибки чтения body
            }
        }
    }

    /**
     * Преобразование массива объектов в текст
     */
    formatData(products) {
        let fileContent = '';
        products.forEach(p => {
            const name = p.name || '';
            const link = `https://www.vprok.ru${p.url || ''}`;
            const rating = p.rating || 0;
            const reviews = p.reviews || 0;
            const currentPrice = p.price || 0;
            const oldPrice = p.oldPrice || null;
            const discount = p.discountPercent ? `${p.discountPercent}%` : '';

            fileContent += `Название товара: ${name}\n`;
            fileContent += `Ссылка на страницу товара: ${link}\n`;
            fileContent += `Рейтинг: ${rating}\n`;
            fileContent += `Количество отзывов: ${reviews}\n`;
            fileContent += `Цена: ${currentPrice}\n`;

            if (oldPrice) {
                fileContent += `Цена до акции: ${oldPrice}\n`;
                fileContent += `Размер скидки: ${discount}\n`;
            }

            fileContent += `---------------------------------------------------\n`;
        });
        return fileContent.trim();
    }

    /**
     * Главный цикл управления
     */
    async run() {
        console.log('1. Запуск браузера...');
        this.browser = await puppeteer.launch({
            headless: true,
            args: ['--no-sandbox', '--disable-setuid-sandbox']
        });

        try {
            this.page = await this.browser.newPage();
            await this.page.setViewport({ width: 1920, height: 1080 });

            // Подписка на ответы
            this.page.on('response', (res) => this.handleResponse(res));

            console.log(`2. Загрузка страницы: ${this.targetUrl}`);
            await this.page.goto(this.targetUrl, { waitUntil: 'domcontentloaded', timeout: 90000 });
            await this.page.waitForSelector('a.Logo_logo__P9XYu', { timeout: 60000 });
            
            // Ожидание асинхронных операций
            await new Promise(r => setTimeout(r, 2000));

            if (!this.finalProducts) {
                throw new Error('Данные не найдены.');
            }

            console.log('3. Форматирование данных...');
            const resultText = this.formatData(this.finalProducts);

            fs.writeFileSync('products-api.txt', resultText, 'utf-8');
            console.log('4. Готово! Результат в products-api.txt');

        } catch (error) {
            console.error('Ошибка:', error.message);
        } finally {
            // Гарантированное закрытие ресурсов
            await new Promise(r => setTimeout(r, 5000));
            if (this.browser) await this.browser.close();
        }
    }
}

// Запуск
const url = process.argv[2];
if (!url) {
    console.error('Ошибка: Укажите ссылку на категорию.');
    process.exit(1);
}

const parser = new VprokParser(url);
parser.run();