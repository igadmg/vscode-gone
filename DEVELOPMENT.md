# Gone для VS Code: разработка

`README.md` — страница расширения в маркетплейсе (по-английски); здесь —
как его разрабатывать. Публикация и установка gonepls — в
`gone/doc/15.editor.md` основного репозитория.

Расширение для `.gone` файлов: Go-синтаксис плюс конструкции GONE
(`entity`/`query`/`world`/`bits`, директивы `//gone:`).

В основном репозитории GONE оно подключено подмодулем
`extensions/vscode-gone`.

## Как запустить

1. Открыть корень репозитория GONE в VS Code.
2. `F5` → конфигурация **Gone: Extension Development Host**
   (она лежит в `.vscode/launch.json` основного репозитория и поднимает
   `--extensionDevelopmentPath=${workspaceFolder}/extensions/vscode-gone`).
3. В открывшемся окне открыть `extensions/vscode-gone/samples/demo.gone`.

После правок грамматики окно перезагружается по `Ctrl+R`; ничего
устанавливать и пересобирать не нужно. Чтобы расширение работало и в обычных
окнах, `.vscode/refresh-extension.sh` копирует его в профиль VS Code, а
`npm run vsix` собирает `gone-X.Y.Z.vsix` и ставит его через
`code --install-extension` (без маркетплейса; `-- --no-install` — только собрать).

## Что подсвечивается

| Конструкция | Что видно |
|---|---|
| `type Player entity {`, `type Q query {`, `type W world {` | `entity`/`query`/`world` — ключевые слова объявления |
| тело `entity`/`query`/`world` | как поля `struct`: имя поля, тип, тег |
| `type Color bits {` | слово `bits` и тело как список битовых полей |
| `Red uint8 : 3`, `A bool : 1; B bool : 1` | имя поля, тип, `:` и ширина (любой целый литерал) — раздельными scope |
| `_ uint64` (поле без ширины) | обычная строка битового поля |
| `type ( Bullet entity { … } )` | то же внутри группы `type ( … )` |
| `entity`/`query`/`world`/`bits` в других местах | ключевые слова: в `.gone` это ключевые слова везде (D50) |
| `//gone:operator +` | директива: `gone`, `:` и имя директивы |
| всё остальное | ровно так, как в обычном Go |

Сниппеты: `entity`, `query`, `world`, `bits`, `gone:operator` (он же `goneop`).

## Как это устроено

`syntaxes/gone.tmLanguage.json` — это грамматика Go, которая поставляется
внутри VS Code (`extensions/go/syntaxes/go.tmLanguage.json`, MIT), с корневым
scope `source.go` → `source.gone` и добавленными правилами GONE. Пересобирается
скриптом (из корня расширения):

```sh
python3 dev/vendor-grammar.py            # VS Code ищется в обычных местах
python3 dev/vendor-grammar.py --source path/to/go.tmLanguage.json
```

Файл руками не правится: меняйте `dev/vendor-grammar.py` и перезапускайте.
Скрипт подключает правила GONE к правилам Go `multi_types` (группы
`type ( … )`) и `keywords`; если апстрим их переименует, скрипт остановится с
ошибкой.

Внутренние scope оставлены с суффиксом `.go` (`keyword.type.go`,
`entity.name.type.go`, …). Это сделано намеренно: любая тема, настроенная
на Go, красит `.gone` файлы правильно, без отдельных правил под Gone.
Собственные scope расширения: `keyword.declaration.gone`,
`variable.other.property.gone`, `punctuation.separator.gone`,
`constant.numeric.width.gone`, `keyword.directive.gone`,
`entity.name.function.directive.gone`.

## Языковой сервер (gonepls)

Для языка `gone` расширение запускает `gonepls` (gopls из подмодуля `tools`,
`tools/gopls/gonepls`) — без ассоциации `*.gone → go` и без Go-расширения.
Клиент — `src/extension.js`, бандл — `out/extension.js` (`npm ci && npm run
build`; `.vscode/refresh-extension.sh` основного репозитория пересобирает его
сам, если исходник новее).

| настройка | по умолчанию | что делает |
|---|---|---|
| `gone.goroot` | тулчейн найденного gonepls, затем `GOROOT` окружения | `GOROOT` сервера; его `bin/` идёт первым в `PATH`, чтобы `go list` был из GONE |
| `gone.serverPath` | `<goroot>/bin/gonepls`, `$GOROOT/bin`, `PATH`, места установки GONE | путь к `gonepls` |
| `gone.overlayPath` | `<workspace>/.gone/overlay.json` | манифест для `GONE_OVERLAY` (пишет `gone overlay` / `gone build`) |
| `gone.serveGoFiles` | `false` | gonepls обслуживает и `.go` (вместе с `"go.useLanguageServer": false`) |
| `gone.serverArgs` | `[]` | флаги `gonepls`, например `["-rpc.trace"]` |
| `gone.serverSettings` | `{}` | настройки gopls (`initializationOptions`) |

В значениях работают `${workspaceFolder}` и `${env:NAME}`. Команда
**Gone: Restart Server**; изменение любой `gone.*` настройки перезапускает
сервер само. Лог — канал вывода **Gone**.

## Ограничения

- Грамматика сама по себе не знает типов: переходы, диагностику и
  автодополнение даёт `gonepls` (ниже).
- Ошибки, которые видит только компилятор, не подсвечиваются:
  `type X entity` без `{`, слово-ключ в роли имени (`var entity = 1`),
  несколько имён в поле `bits`, параметры типа у объявления GONE.
- Набор слов объявлений зашит в грамматику. Если появятся слова, которые
  вводят расширения GONE (`gone/doc/08.extensions.md`), их надо будет
  добавить в `dev/vendor-grammar.py`.

## Проверка

`dev/tokenize.js` печатает scope каждого токена. Он берёт `vscode-textmate`
и `vscode-oniguruma` из установленного VS Code, поэтому ничего ставить не
нужно — достаточно запустить его Electron в режиме node:

```sh
ELECTRON_RUN_AS_NODE=1 code-executable dev/tokenize.js samples/demo.gone
```

(`code-executable` — сам бинарник VS Code, на Windows `Code.exe`, а не
скрипт `code` из `bin/`.) С флагом `--go` файл разбирается грамматикой Go из
VS Code: на обычном Go-коде вывод обеих грамматик должен совпадать.
