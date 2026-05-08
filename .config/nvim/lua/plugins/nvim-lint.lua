return {
  "mfussenegger/nvim-lint",
  event = { "BufReadPost", "BufWritePost", "InsertLeave" },
  config = function()
    require("lint").linters_by_ft = {
      terraform = { "tflint" },
    }
    vim.api.nvim_create_autocmd({ "BufWritePost", "BufReadPost", "InsertLeave" }, {
      pattern = { "*.tf", "*.tfvars" },
      callback = function()
        require("lint").try_lint()
      end,
    })
  end,
}
