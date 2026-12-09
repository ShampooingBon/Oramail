import sys
from PySide6.QtWidgets import QApplication
from oramail.ui import Window, STYLE
app = QApplication(sys.argv); app.setApplicationName("Oramail"); app.setStyle("Fusion"); app.setStyleSheet(STYLE)
w = Window(); w.show(); sys.exit(app.exec())
