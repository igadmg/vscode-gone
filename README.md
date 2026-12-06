# Gone для VS Code

Расширение для `.gone` файлов: Go-синтаксис плюс конструкции GONE
(`entity`/`query`/`world`/`bits`, директивы `//gone:`).

## Language server

Расширение поднимает **gonepls** — gopls, собранный с поддержкой `.gone`: файл
отдаётся серверу как материализованный компилятором Go-текст, а `//line`
директивы возвращают позиции в исходник. Сервер запускается для языка `gone`,
переопределять ассоциацию `*.gone` на `go` не нужно.

Настройки:

| настройка | по умолчанию | смысл |
|---|---|---|
| `gone.serverPath` | `gonepls` | путь к бинарю (или имя в PATH) |
| `gone.goroot` | пусто | GOROOT тулчейна GONE; пусто — из окружения |
| `gone.overlayPath` | пусто | манифест `.gone` → Go; пусто — `<workspace>/.gone/overlay.json` |

Манифест пишет драйвер: `gone overlay ./src` (или любая сборка через `gone`).
Сервер читает его один раз за процесс — после обновления манифеста выполни
**Gone: Restart Server** (или перезагрузи окно).

Сборка расширения (бандл `out/extension.js` уже в репозитории):

```sh
npm ci
npm run build
```

## Как запустить

1. Открыть корень репозитория в VS Code.
2. `F5` → конфигурация **Gone: Extension Development Host**
   (она лежит в `.vscode/launch.json` и поднимает
   `--extensionDevelopmentPath=$PWD/extensions/vscode`).
3. В открывшемся окне посмотреть на `extensions/vscode/samples/demo.gone`.

После правок грамматики окно перезагружается по `Ctrl+R`; ничего
устанавливать и пересобирать не нужно.

## Что подсвечивается

| Конструкция | Что видно |
|---|---|
| `type Player entity {`, `type Q query {`, `type W world {` | `entity`/`query`/`world` — ключевые слова объявления |
| `type Color bits {` | слово `bits` и тело как список битовых полей |
| `Red uint8 : 3` | имя поля, тип, `:` и ширина поля — раздельными scope |
| `_ uint64` (поле без ширины) | обычная строка битового поля |
| `//gone:operator +` | директива: `gone`, `:` и имя директивы |
| всё остальное | ровно так, как в обычном Go |

Сниппеты: `entity`, `query`, `world`, `bits`, `gone:operator`.

## Как это устроено

`syntaxes/gone.tmLanguage.json` — это грамматика Go, которая поставляется
внутри VS Code (`extensions/go/syntaxes/go.tmLanguage.json`, MIT), с корневым
scope `source.go` → `source.gone` и добавленными правилами GONE.
Пересобирается скриптом:

```sh
python3 extensions/vscode/dev/vendor-grammar.py
```

Файл руками не правится: меняйте `dev/vendor-grammar.py` и перезапускайте.

Внутренние scope оставлены с суффиксом `.go` (`keyword.type.go`,
`entity.name.type.go`, …). Это сделано намеренно: любая тема, настроенная
на Go, красит `.gone` файлы правильно, без отдельных правил под Gone.
Собственные scope расширения: `keyword.declaration.gone`,
`variable.other.property.gone`, `punctuation.separator.gone`,
`constant.numeric.width.gone`, `keyword.directive.gone`.

## Ограничения

- Подсветка и LSP независимы: грамматика работает всегда, сервер — когда
  задан `gonepls` и есть манифест. Если сервер не поднялся, остаётся подсветка.
- `entity`/`query`/`world`/`bits` распознаются лишь там, где они действительно
  контекстные: после `type X` и при `{` на той же строке. `type X entity`
  без тела подсвечивается как обычный Go-тип — так и задумано в языке.
- Тело `bits` заканчивается на первой `}`; вложенных фигурных скобок в
  битовых полях язык не допускает.

## Проверка

Открыть `samples/demo.gone` в окне Extension Development Host.
`samples/highlight.png` — как этот файл выглядит в тёмной теме Dark Modern
(рендер грамматики, не скриншот VS Code).
