module.exports = {
  apps: [
    {
      name: "APP_BB10",
      script: "app.py",
      cwd: "/root/p2p_dispatcher",
      interpreter: "python3",
      env: {
        PORT: 5110,
        DB_NAME: "db_bb10.sqlite",
        APP_NAME: "BB10"
      }
    },
    {
      name: "APP_BB5",
      script: "app.py",
      cwd: "/root/p2p_dispatcher",
      interpreter: "python3",
      env: {
        PORT: 5105,
        DB_NAME: "db_bb5.sqlite",
        APP_NAME: "BB5"
      }
    },
    {
      name: "APP_BB9",
      script: "app.py",
      cwd: "/root/p2p_dispatcher",
      interpreter: "python3",
      env: {
        PORT: 5109,
        DB_NAME: "db_bb9.sqlite",
        APP_NAME: "BB9"
      }
    }
  ]
};