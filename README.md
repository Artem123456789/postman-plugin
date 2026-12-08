# postman-plugin

<!-- Plugin description -->
Browse and manage your Postman workspaces, collections, folders and requests without leaving the IDE.

- Connect with a Postman API key; it is stored in the IDE password safe.
- Browse workspaces, collections, folders and requests in a tree.
- Create, rename and delete workspaces, collections, folders and requests.
- Edit a request's name, method, URL, query params, headers and body (none, raw with a language, form-data, x-www-form-urlencoded), with Postman-style switches to turn rows off, and save it back to Postman.
- Send requests from your collections and see the status, time, size, headers and body of the response (JSON pretty-printed, images shown inline).
- Manage environments: create, rename and delete them, edit their variables (including secret ones), and pick the active one per workspace. `{{variables}}` are filled in from the active environment, the collection variables and dynamic variables such as `{{$guid}}` and `{{$timestamp}}`.

<!-- Plugin description end -->

## Installation

- Using the IDE built-in plugin system:
  
  <kbd>Settings/Preferences</kbd> > <kbd>Plugins</kbd> > <kbd>Marketplace</kbd> > <kbd>Search for "PostmanAgent"</kbd> >
  <kbd>Install</kbd>

---
Plugin based on the [IntelliJ Platform Plugin Template][template].

[template]: https://github.com/JetBrains/intellij-platform-plugin-template
