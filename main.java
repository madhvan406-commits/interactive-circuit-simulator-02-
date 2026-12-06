import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

/**
 * Robotics Explained - Complete Working Web App (Java)
 * Uses Java's built-in com.sun.net.httpserver.HttpServer (zero external dependencies).
 * Compile: javac RoboticsWebApp.java
 * Run:     java RoboticsWebApp
 * Open:    http://127.0.0.1:8081
 */
public class RoboticsWebApp {

    private static final String HTML_PAGE = """
        <!DOCTYPE html>
        <html lang="en">
        <head>
          <meta charset="UTF-8" />
          <title>Robotics Explained - Java Web App</title>
          <style>
            body { font-family: system-ui, sans-serif; background: #0b1