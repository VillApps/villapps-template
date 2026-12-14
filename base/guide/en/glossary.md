# Glossary

One name per concept: use the **Term** in the app and with the person. The words under **Also said** are what people or
other tools call the same thing; they are not names in VillApps, so do not write them in the app. `Page` is the page of the guide that explains it.

| Term | What it is | Also said | Page |
|---|---|---|---|
| app | What the person builds and uses: the folder `app/`, its atoms and its data | application, program | architecture |
| base | The open template in `base/`: arrives by update, never edited in an app | template, framework | update-the-base |
| engine | The separate closed program that stores the data, checks every file and enforces the permissions | host, backend | architecture |
| atom | A file of the app the engine reads and checks; its kind is `screen`, `menu`, `query`, `tool`… | component, config file | architecture |
| screen | An atom: a folder `app/screens/<name>/` | tab | capture-screen |
| capture screen | A screen the base draws from its `screen.json`: a list and a form over one table | form, data-entry form | capture-screen |
| record | One row of a capture screen's table | row, item | capture-screen |
| field | One value of a record, declared in `fields` of a screen | column, property | add-a-field |
| field type | The `type` of a field (`text`, `choice`…), or one of your own | data type, widget | add-a-field |
| menu | `menus/main.json`: the entries that open screens | navigation, nav bar | capture-screen |
| menu entry | One line of a menu that opens a screen | menu item, link | capture-screen |
| query | An atom: one read-only SQL statement; views and reports read only through it | SQL, dataset | own-view |
| report | A screen the base draws from a declaration: filters, indicators, charts, tables | dashboard, analytics | reports |
| indicator | A figure of a report that sums up a column | KPI, metric, tile | reports |
| chart | A drawing of query rows in a report: one of the base's 21 types, or one of your own | graph, plot | reports |
| own view | A screen with `"view": "custom"` and a `View.tsx` you write | custom view, view of your own | own-view |
| tool | An atom that offers a query or an action with code to every connected AI | AI tool, function call | ai-tool |
| AI | Whichever AI is connected to the app through the engine: the group `ai` | assistant, agent, model | permissions |
| AI step | An atom: a request to the AI inside a process, answered with a value of a declared shape | prompt, AI call | ai-step |
| action with code | An atom `function`: code the engine runs after the owner approves it | function, script, job | function |
| load | An atom: how an Excel or CSV file is read into one capture screen; the person confirms each run | import, upload | load |
| source | An atom: an external PostgreSQL database a query reads live, read-only | external database, data source | source |
| entry | An atom: a link that lets someone outside write the declared fields of a capture screen | public form, webhook | entry |
| blueprint | The map of the person's business kept by the `blueprint` tool, seen on «Your project» | project map, plan | blueprint |
| area | A part of the business in the blueprint; it holds processes | department | blueprint-map |
| process | A way something is done, in an area; it holds parts | workflow, flow | blueprint-map |
| part | An idea, function or pending item of a process, with its state | task, to-do | blueprint-map |
| batch | One `write` of the blueprint tool: all of its changes or none | changeset, update | blueprint |
| works | The mode where the engine follows the folder: what you save shows | development mode, draft | production |
| production | The mode where the app runs from a photo of the folder: edits wait | live, release | production |
| group | People who share permissions: `owner`, `ai`, `admins` or one the owner creates | role, team | people |
| permission | What a group may do over a screen, a query, an action or the whole app; denying wins. Files and the contract spell one `grant` (`grants`, `replaceGrants`) | privilege, access right | permissions |
| owner | The person who owns the machine; does everything, only on the engine's screens | user, account holder | permissions |
| person | The human you work for; also each human the owner adds to a group | end user, customer | people |
| guest | A person the owner added, who uses the published page over a network | invitee, remote user | people |
| approvals | The engine's screen where the person approves or confirms what you prepared | pending changes, changes to confirm | permissions |
| server | A machine running VillApps that the person links, listed on «My servers» | remote engine | operate-villapps |
| instance | An app created on a server from an installed system; its files are the system's version plus its own layer | copy, deployment | licensed-system |
| window | The app's window that the person has open; `show` takes it to a screen | browser tab, frame | with-the-person |
| `.villa` file | A file with a copy of an app that the person opens in VillApps | archive, bundle | operate-villapps |
| backup | A saved copy of the app's data, with its permissions, that the person restores | snapshot, dump | operate-villapps |
