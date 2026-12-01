# # predicting 

# colors = ["red", "orange", "yellow", "green", "blue", "purple"]
# # a) Display the first three colors
# print(colors[:3])
# # b) Display the last three colors
# print(colors[3:])
# # c) Display "yellow" and "green"
# print(colors[2:3])
# # d) Display all colors except "red"
# print(colors[1:])
# # e) Display all colors except "purple"
# print(colors[:5])

# copy = colors.copy()

# print(copy)


# fruits = ["apple", "banana", "orange"]
# new_fruits = fruits[:]
# new_fruits.append("grape")
# print(fruits)
# print(new_fruits)

# print("----------")

# fruits = ["apple", "banana", "orange"]
# new_fruits = fruits
# new_fruits.append("grape")
# print(fruits)
# print(new_fruits)

marks = [45, 42, 75, 38, 90, 85]
for mark in marks:
    if mark < 50:
        marks.remove(mark)
print(marks)