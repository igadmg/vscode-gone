# Сторонний код

`syntaxes/gone.tmLanguage.json` — производная от грамматики Go, которая
поставляется вместе с Visual Studio Code:

- файл: `extensions/go/syntaxes/go.tmLanguage.json` в установке VS Code
  (в этой системе — `/usr/share/code/resources/app/extensions/go/syntaxes/go.tmLanguage.json`);
- правая сторона: Microsoft, лицензия MIT, файл бандлится в VS Code;
- грамматика сгенерирована апстримом из <https://github.com/worlpaker/go-syntax>
  (коммит `4a9b120a52c30e209133ab69e868e13c980be40e`, указан в поле `version`).

Изменения против исходника: переименован корневой scope
`source.go` → `source.gone`, имя `Go` → `Gone`, удалено поле
`information_for_contributors`, в начало `patterns` добавлен `#gone`,
в `repository` добавлены правила Gone (`gone`, `gone-directive`,
`gone-bits-declaration`, `gone-bits-field`, `gone-declaration`).
Всё это делает `dev/vendor-grammar.py`; других правок в файле нет.

Лицензия MIT требует сохранять уведомление об авторских правах при
распространении. Если расширение когда-нибудь будет публиковаться в
маркетплейсе, рядом с ним нужен текст лицензии MIT Microsoft.
