return {
  "nvim-telescope/telescope.nvim",
  version = "*",
  dependencies = {
    "nvim-lua/plenary.nvim",
    { "nvim-telescope/telescope-fzf-native.nvim", build = "make" },
  },
  keys = {
    { "<leader> ", "<cmd>Telescope find_files hidden=true no_ignore=true<cr>", desc = "Find Files" },
    { "<leader>/", "<cmd>Telescope live_grep<cr>", desc = "Live Grep" },
    { "<leader>fo", "<cmd>Telescope oldfiles<cr>", desc = "Old Files (history)" },
    { "<leader>fr", "<cmd>Telescope oldfiles cwd_only=true<cr>", desc = "Recent Files (cwd)" },
    { "<leader>fb", "<cmd>Telescope buffers<cr>", desc = "Buffers" },
  },
  config = function()
    require("telescope").setup({
      defaults = {
        file_ignore_patterns = { "%.git/" },
        -- ファイル名を行頭に表示し、ディレクトリは後ろに淡色で出す
        -- (パスがほぼ同じで長いファイル名でもファイル名で識別しやすくなる)
        path_display = { "filename_first" },
        -- ウィンドウを広めにとってファイル名が途中で切れにくくする
        layout_config = {
          horizontal = { width = 0.95, preview_width = 0.5 },
        },
      },
    })
    require("telescope").load_extension("fzf")
  end,
}
