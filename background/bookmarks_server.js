// Here bookmarks are cached for fast retrieval on the sidebar or popup
// On bookmark modifications the cache is updated to refresh the data
// On refresh the bookmarks are sent to the applications
// Updates work with a 1 second bouncer to avoid many updates in a short time
// The applications store this data in their own cache arrays that they get from here
// The idea of this is to make bookmark retrieval much faster when many bookmarks exist
// Since the native getTree function is currently slow
// The background is not persistent, the browser suspends it when idle and the cache is lost
// So event listeners must be added synchronously at startup, else they can't wake it up
// And the cache is filled on demand, not on every startup

import {App} from "./utils.js"

let bookmarks_active = false
let bookmarks_loaded = false
let bookmark_items = []
let bookmark_folders = []
let refresh_promise
let refresh_pending = false
let refresh_pending_send = false

let bookmark_debouncer = App.debouncer(() => {
  // Something changed, so a refresh already in progress is outdated
  refresh_bookmarks(true, true)
}, 1000)

App.browser().runtime.onMessage.addListener((request, sender, respond) => {
  if (request.action === `send_bookmarks`) {
    if (bookmarks_loaded) {
      respond({
        items: bookmark_items,
        folders: bookmark_folders,
      })
      return
    }

    refresh_bookmarks(false).then(() => {
      respond({
        items: bookmark_items,
        folders: bookmark_folders,
      })
    }).catch(() => {
      respond({
        items: [],
        folders: [],
      })
    })

    return true
  }
})

App.browser().permissions.onAdded.addListener(async (obj) => {
  if (obj.permissions && obj.permissions.includes(`bookmarks`)) {
    App.print(`BG: Bookmarks permission granted`)

    start_bookmarks()
    await refresh_bookmarks(false)
    send_bookmarks(true)
  }
})

App.browser().permissions.onRemoved.addListener((obj) => {
  if (obj.permissions && obj.permissions.includes(`bookmarks`)) {
    App.print(`BG: Bookmarks permission removed`)
    bookmarks_active = false
    bookmarks_loaded = false
    bookmark_items = []
    bookmark_folders = []
  }
})

// Only one refresh runs at a time
// With rerun, it runs again when done if one is already in progress
function refresh_bookmarks(send = true, rerun = false) {
  if (refresh_promise) {
    if (rerun) {
      refresh_pending = true
      refresh_pending_send = refresh_pending_send || send
    }

    return refresh_promise
  }

  refresh_promise = do_refresh_bookmarks(send).finally(() => {
    refresh_promise = undefined

    if (refresh_pending) {
      let pending_send = refresh_pending_send
      refresh_pending = false
      refresh_pending_send = false
      return refresh_bookmarks(pending_send, true)
    }
  })

  return refresh_promise
}

async function do_refresh_bookmarks(send = true) {
  let items = []
  let folders = []

  if (!await App.browser().permissions.contains({permissions: [`bookmarks`]})) {
    return
  }

  let nodes = await App.browser().bookmarks.getTree()

  function traverse(bookmarks) {
    for (let bookmark of bookmarks) {
      let title = bookmark.title
      let children = bookmark.children
      let node = bookmark

      // Don't send the nested children, it makes the data many times bigger
      // An empty list is kept since it's used to detect folders
      if (children) {
        node = {...bookmark, children: []}
      }

      // In Chrome, root nodes often have empty titles,
      // but we still need to traverse their children.
      // Bookmarks without a title are still valid
      if (title || (!children && bookmark.url)) {
        items.push(node)
      }

      // Check for children instead of type === `folder`
      if (children) {
        if (title) {
          folders.push(node)
        }

        traverse(children)
      }
    }
  }

  traverse(nodes)

  // Use || 0 to prevent sort errors if these properties are missing on some nodes
  items.sort((a, b) => (b.dateAdded || 0) - (a.dateAdded || 0))
  folders.sort((a, b) => (b.dateGroupModified || 0) - (a.dateGroupModified || 0))

  bookmark_items = items
  bookmark_folders = folders
  bookmarks_loaded = true

  if (send) {
    send_bookmarks()
  }

  App.print(`BG: Bookmarks refreshed: ${folders.length} folders and ${items.length} items`)
}

function send_bookmarks(show_mode = false) {
  try {
    let res = App.browser().runtime.sendMessage({
      action: `refresh_bookmarks`,
      items: bookmark_items,
      folders: bookmark_folders,
      show_mode,
    })

    if (res && res.catch) {
      res.catch(() => {})
    }
  }
  catch (err) {
    // Ignore
  }
}

// This must run synchronously at startup
// Listeners added later are not able to wake up the background
export function start_bookmarks() {
  if (bookmarks_active) {
    return
  }

  // The API only exists when the permission is granted
  let api = App.browser().bookmarks

  if (!api) {
    App.print(`BG: No bookmarks permission`)
    return
  }

  api.onCreated.addListener((id, info) => {
    bookmark_debouncer.call()
  })

  api.onRemoved.addListener((id, info) => {
    bookmark_debouncer.call()
  })

  api.onChanged.addListener((id, info) => {
    bookmark_debouncer.call()
  })

  api.onMoved.addListener((id, info) => {
    bookmark_debouncer.call()
  })

  bookmarks_active = true
}
