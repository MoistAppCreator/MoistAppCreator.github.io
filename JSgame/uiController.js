class uiController {
    constructor(canvas, jsonFilePath) {
        this.canvas = canvas;
        this.ctx = this.canvas.getContext("2d");

        this.containers = [];
        this.loadJson(jsonFilePath);

        // Buttons to draw on the canvas: { x, y, width, height, text, onClick }
        this.buttons = [];

        // Attach event listener for clicks
        this.canvas.addEventListener("mousedown", (event) => this.handleClick(event));
    }


    async loadJson(jsonFilePath) {
        try {
            const response = await fetch(jsonFilePath);
            const data = await response.json();
            this.parseJson(data);
            this.renderUI();
        } catch (error) {
            console.error("Failed to load JSON file:", error);
        }
    }


    parseJson(data) {
        data.containers.forEach((container) => {
                let frame = [];
                let buttons = [];
                let texts = [];
                if (container.frame) {
                    container.frame = new uiFrame(container.frame);
                }
                if (container.buttons) {
                    container.buttons = container.buttons.map((button) => new uiButton(button));
                }
                if (container.texts) {
                    container.texts = container.texts.map((text) => new uiText(text));
                }
            this.containers.push(new uiContainer(frame, buttons, texts));
        })
    };

    renderUI() {
    };

    // Draw all UI elements
    draw() {
        this.buttons.forEach((button) => this.drawButton(button));
    }

    // Draw a single button
    drawButton(button) {
        const { x, y, width, height, text } = button;
        this.ctx.fillStyle = "blue";
        this.ctx.fillRect(x, y, width, height);

        this.ctx.fillStyle = "white";
        this.ctx.font = "20px Arial";
        this.ctx.textAlign = "center";  
        this.ctx.textBaseline = "middle";
        this.ctx.fillText(text, x + width / 2, y + height / 2);
    }

    // Handle click events
    handleClick(event) {
        const rect = this.canvas.getBoundingClientRect();
        const mouseX = (event.clientX - rect.left) * this.canvas.width / rect.width;
        const mouseY = (event.clientY - rect.top) * this.canvas.height / rect.height;

        this.buttons.forEach((button) => {
            if (
                mouseX > button.x &&
                mouseX < button.x + button.width &&
                mouseY > button.y &&
                mouseY < button.y + button.height
            ) {
                button.onClick(); // Trigger button's onClick handler
            }
        });
    }
}

// Export UI module
export { uiController };

class uiContainer{
    constructor(frame, buttonArray, textArray) {
        this.frame = frame;
        this.buttons = buttonArray;
        this.texts = textArray;
    }

    render(params) {
        
    }
  }

class uiFrame{

}

class uiButton{

}

class uiText{

}
