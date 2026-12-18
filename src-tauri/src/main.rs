// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // `qorvii --mcp` is the MCP server for AI tools: no window, just stdio.
    // It lives in the app's own binary so there is nothing else to install.
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.first().map(String::as_str) == Some("--mcp") {
        std::process::exit(qorvii_lib::mcp::run_with(args[1..].to_vec()));
    }
    qorvii_lib::run()
}
