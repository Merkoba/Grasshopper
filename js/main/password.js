App.generate_password = (hard = false) => {
  let password = App.make_password(hard)

  App.show_textarea({
    title: `Password`,
    title_icon: App.key_icon,
    text: password,
    simple: true,
    monospace: true,
    buttons: [
      {
        text: `Close`,
        action: () => {
          App.close_textarea()
        },
      },
      {
        text: `Easy`,
        action: () => {
          App.generate_password()
        },
      },
      {
        text: `Hard`,
        action: () => {
          App.generate_password(true)
        },
      },
      {
        text: `Copy`,
        action: () => {
          App.textarea_copy()
        },
      },
    ],
  })
}

// Passwords must not use Math.random since it is predictable
App.secure_random = () => {
  let arr = new Uint32Array(1)
  crypto.getRandomValues(arr)
  return arr[0] / 0x100000000
}

App.make_password = (hard = false) => {
  let rand = App.secure_random

  if (hard || App.get_setting(`hard_passwords`)) {
    let possible = `ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789`
    let text = ``

    for (let i = 0; i < App.password_length; i++) {
      text += possible[App.random_int({min: 0, max: possible.length - 1, rand})]
    }

    return text
  }

  App.load_wordlist()
  let max = App.wordlist.length - 1
  let index_1 = App.random_int({min: 0, max, rand})
  let index_2 = App.random_int({min: 0, max, rand, exclude: [index_1]})
  let num = App.random_int({min: 10, max: 999, rand})
  return `${App.wordlist[index_1]}${App.wordlist[index_2]}${num}`
}
